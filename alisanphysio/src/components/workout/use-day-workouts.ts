"use client";

/**
 * The client side of lib/workout for one program: a session per day and the
 * log of finished workouts. The phone's storage is the truth: every step is
 * saved at once, and it is read after mount (the server and the first client
 * render show untouched days), when the page comes back to the front and when
 * another tab wrote to it. So an old tab never brings back what is finished.
 * On the client's own pages it meets the copies on the account there too
 * (lib/workout-keep's `meet`), and every change goes to the account at once.
 * The staff "view as client" preview keeps its workout on that device in a
 * place of its own, and nothing of it is ever written down.
 *
 * The next state is computed in the event handler itself (a ref mirrors the
 * state), so a caller can act on the result right away.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ViewDay } from "@/lib/programme-view";
import {
  addLogEntry,
  dayFingerprint,
  deletedSession,
  endedAt,
  exerciseAsk,
  finishEntry,
  hasTicks,
  isStale,
  mergeLogs,
  newSession,
  serializeSession,
  isComplete,
  workoutStep,
  worthKeeping,
  type ExerciseAsk,
  type WorkoutInput,
  type WorkoutLogEntry,
  type WorkoutSession,
} from "@/lib/workout";
import { isBehind, meet, readKept, takeUp, type DayNow } from "@/lib/workout-keep";
import type { AccountSide } from "./use-account-side";
import {
  isWorkoutKey,
  readStoredWorkouts,
  readWorkoutLog,
  removeLegacyWorkouts,
  removeStoredWorkout,
  writeStoredWorkout,
  writeWorkoutLog,
} from "./workout-storage";
import { recordId } from "./record-id";

/** A tone this long after its moment is only confusing. */
const LATE_MS = 1500;

interface State {
  /** The storage was read: "Last done", "In progress" may be shown. */
  ready: boolean;
  /** One per day that was opened or found on the phone. */
  sessions: Record<number, WorkoutSession>;
  log: WorkoutLogEntry[];
  /** Days whose workout the phone's storage did not take. */
  unkept: ReadonlySet<number>;
  /** Days whose workout was already under way when the page was loaded, until the client was welcomed back or went on. */
  pickedUp: ReadonlySet<number>;
}

export interface DayWorkouts {
  ready: boolean;
  log: WorkoutLogEntry[];
  asks: readonly (readonly ExerciseAsk[])[];
  /** The day's session; an untouched one when nothing was done yet. */
  sessionFor: (dayIndex: number) => WorkoutSession;
  /** One step; returns the day's session after it. */
  act: (dayIndex: number, input: WorkoutInput) => WorkoutSession;
  /** The timer's time passes: how many tones to give now (0 = nothing just happened). */
  clock: (dayIndex: number) => 0 | 1 | 2;
  /** Finish and save: the record, or null when nothing was ticked (then nothing is saved). */
  finish: (dayIndex: number, markRest: boolean) => WorkoutLogEntry | null;
  /** "Delete this workout": gone from the phone and the account, and never written down. Gives back what brings it back. */
  discard: (dayIndex: number) => (() => void) | null;
  /** The phone's storage has it. */
  onPhone: (dayIndex: number) => boolean;
  pickedUp: ReadonlySet<number>;
  /** The client saw "Welcome back". */
  welcomed: (dayIndex: number) => void;
}

const NONE: readonly WorkoutLogEntry[] = [];
const NO_DAYS: ReadonlySet<number> = new Set();
const BLANK: State = { ready: false, sessions: {}, log: [], unkept: NO_DAYS, pickedUp: NO_DAYS };

/** The same workout on the same day; which page read the program when is no reason to write it again (two tabs would never stop). */
const sameText = (a: string, b: string): boolean => a.replace(/,"asOf":\d+/, "") === b.replace(/,"asOf":\d+/, "");

const without = (days: ReadonlySet<number>, day: number): ReadonlySet<number> => (days.has(day) ? new Set([...days].filter((d) => d !== day)) : days);

export function useDayWorkouts({
  days,
  scope,
  preview = false,
  known = NONE,
  account = null,
  onRecord,
  asOf,
  onBehind,
}: {
  days: ViewDay[];
  scope: string | null;
  /** The staff preview: no log, no record, nothing left behind. */
  preview?: boolean;
  /** The program's workouts the server has: another phone's, or from before signing out. */
  known?: readonly WorkoutLogEntry[];
  /** The signed-in client's own pages: the copies on the account. */
  account?: AccountSide | null;
  /** A workout was written down. */
  onRecord?: (entry: WorkoutLogEntry) => void;
  /** When the server read the program for this page. */
  asOf?: number;
  /** A workout goes on with a newer program than this page has: get it. */
  onBehind?: () => void;
}): DayWorkouts {
  const asks = useMemo(() => days.map((day) => day.exercises.map(exerciseAsk)), [days]);
  const daysNow = useMemo(
    () => days.map((day, i): DayNow => ({ title: day.title, print: dayFingerprint(day.exercises.map((e) => e.planned ?? e.name)), asks: asks[i], asOf })),
    [days, asks, asOf],
  );
  const untouched = useMemo(() => asks.map((a) => newSession(a)), [asks]);
  const [state, setState] = useState<State>(BLANK);
  const ref = useRef(state);
  /** By day number: what the phone's storage did not take (private mode, full). */
  const memory = useRef({ scope, kept: new Map<number, string>() });
  const onRecordRef = useRef(onRecord);
  const onBehindRef = useRef(onBehind);
  useEffect(() => {
    onRecordRef.current = onRecord;
    onBehindRef.current = onBehind;
  }, [onRecord, onBehind]);

  const commit = useCallback((next: State) => {
    ref.current = next;
    setState(next);
  }, []);

  /** Keeps a day's workout on the phone; its text, or null when there is nothing to keep. */
  const save = useCallback(
    (dayIndex: number, session: WorkoutSession): string | null => {
      const day = daysNow[dayIndex];
      const { kept } = memory.current;
      const dayNumber = dayIndex + 1;
      kept.delete(dayNumber);
      if (!worthKeeping(session)) {
        removeStoredWorkout(scope, dayNumber);
        return null;
      }
      const raw = serializeSession(session, day.print, day);
      if (!writeStoredWorkout(scope, dayNumber, raw)) kept.set(dayNumber, raw);
      return raw;
    },
    [scope, daysNow],
  );

  const unkept = () => new Set([...memory.current.kept.keys()].map((dayNumber) => dayNumber - 1));

  /** Reads the phone again, and the account's copies; what was forgotten, or lost its day, is written down. */
  const refresh = useCallback(() => {
    if (memory.current.scope !== scope) {
      memory.current = { scope, kept: new Map() };
      ref.current = BLANK;
    }
    const { kept } = memory.current;
    const now = Date.now();
    const stored = new Map(readStoredWorkouts(scope).map(({ dayNumber, raw }) => [dayNumber, raw]));
    for (const [dayNumber, raw] of kept) stored.set(dayNumber, raw);
    // One that goes on with a newer program than this page has is left as it is.
    const behind = ({ raw }: { raw: string }) => {
      const one = readKept(raw);
      return one !== null && isBehind(one, daysNow);
    };
    const found = [...stored].map(([dayNumber, raw]) => ({ dayNumber, raw }));
    const phone = found.filter((one) => !behind(one));
    let log = mergeLogs(mergeLogs(preview ? [] : readWorkoutLog(scope), known), ref.current.log);

    // First the phone and the account become one list, then the program as it is now takes it up.
    const theirs = account?.copies() ?? [];
    const copies = theirs.filter((copy) => !behind(copy));
    const ids = [...copies.map((copy) => copy.id), ...phone.map(({ raw }) => readKept(raw)?.session.id)];
    const finished = new Set([...log.map((entry) => entry.id), ...ids.filter((id) => id && account?.isOver(id))].filter((id): id is string => Boolean(id)));
    const { workouts, absorbed } = account
      ? meet(phone, copies, { days: daysNow, finished, unsent: account.unsent(), now })
      : { workouts: phone, absorbed: [] };
    const { sessions, closed } = takeUp(workouts, daysNow, now, recordId);

    const ahead = new Set(found.filter((one) => !phone.includes(one)).map((one) => one.dayNumber));
    for (const dayNumber of ahead) {
      const shown = ref.current.sessions[dayNumber - 1];
      if (shown) sessions[dayNumber - 1] = shown;
    }
    for (const dayNumber of stored.keys()) {
      if (ahead.has(dayNumber) || sessions[dayNumber - 1]) continue;
      kept.delete(dayNumber);
      removeStoredWorkout(scope, dayNumber);
    }
    if (!preview) {
      for (const entry of closed) log = addLogEntry(log, entry);
      if (closed.length) writeWorkoutLog(scope, log);
    }
    const goesOn = new Set(closed.map((entry) => entry.id));
    const going: { dayNumber: number; raw: string }[] = [];
    for (const key of Object.keys(sessions)) {
      const i = Number(key);
      goesOn.add(sessions[i].id);
      if (ahead.has(i + 1)) continue;
      const before = stored.get(i + 1);
      const day = daysNow[i];
      const raw = serializeSession(sessions[i], day.print, day);
      if (before === undefined || !sameText(before, raw)) save(i, sessions[i]);
      going.push({ dayNumber: i + 1, raw });
      sessions[i] = workoutStep(sessions[i], { type: "clock", now }, asks[i]);
    }
    // Known only now that the phone keeps what they had.
    for (const copy of copies) account?.know(copy);
    for (const one of going) account?.sendIfNew(one);
    // Went into another one, or is over without anything to write down: the copy goes too.
    for (const { id, changedAt } of absorbed) account?.drop({ id, changedAt }, 1);
    for (const { dayNumber, raw } of workouts) {
      const session = account && readKept(raw)?.session;
      if (session && !goesOn.has(session.id)) account.drop(session, dayNumber);
    }

    const pickedUp = ref.current.ready
      ? ref.current.pickedUp
      : new Set(Object.keys(sessions).map(Number).filter((i) => hasTicks(sessions[i])));
    commit({ ready: true, sessions, log, unkept: unkept(), pickedUp });
    if (!preview) for (const entry of closed) onRecordRef.current?.(entry);
    if (ahead.size > 0 || copies.length < theirs.length) onBehindRef.current?.();
  }, [scope, preview, daysNow, asks, known, account, commit, save]);

  // The phone's storage is the outside world: read after mount, and again when
  // Alişan's save changed the days under an open page.
  useEffect(() => {
    removeLegacyWorkouts(scope);
    refresh();
  }, [scope, refresh]);

  useEffect(() => {
    if (!scope) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    const onStorage = (event: StorageEvent) => {
      if (isWorkoutKey(event.key, [scope])) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onShow);
    window.addEventListener("storage", onStorage);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("storage", onStorage);
    };
  }, [scope, refresh]);

  const sessionFor = useCallback(
    (dayIndex: number) => {
      const session = state.sessions[dayIndex];
      return session && session.ticks.length === asks[dayIndex]?.length ? session : untouched[dayIndex];
    },
    [state.sessions, asks, untouched],
  );

  const act = useCallback(
    (dayIndex: number, input: WorkoutInput) => {
      const now = Date.now();
      const held = ref.current.sessions[dayIndex];
      // The page stayed open for days: the old workout is written down first.
      if (held && isStale(held, now)) refresh();
      const cur = ref.current;
      const before = cur.sessions[dayIndex] ?? untouched[dayIndex];
      let after = workoutStep(before, { ...input, now } as Parameters<typeof workoutStep>[1], asks[dayIndex] ?? []);
      if (after === before) return before;
      if (worthKeeping(after) && after.id === null) after = { ...after, id: recordId() };
      const raw = save(dayIndex, after);
      const changed = after.changedAt !== before.changedAt;
      commit({
        ...cur,
        sessions: { ...cur.sessions, [dayIndex]: after },
        unkept: unkept(),
        pickedUp: changed ? without(cur.pickedUp, dayIndex) : cur.pickedUp,
      });
      // At once, and only what was done: another exercise on the screen goes along with the next change.
      if (changed && account) {
        if (raw) account.send({ dayNumber: dayIndex + 1, raw });
        else account.drop(after, dayIndex + 1);
      }
      return after;
    },
    [asks, untouched, refresh, save, commit, account],
  );

  const clock = useCallback(
    (dayIndex: number) => {
      const before = ref.current.sessions[dayIndex];
      const position = before?.timer?.position;
      if (!before || position === undefined) return 0;
      const after = act(dayIndex, { type: "clock" });
      if (after === before) return 0;
      const ticked = after.ticks[position] > before.ticks[position];
      const at = ticked ? after.lastTickAt : after.timer?.since;
      // Back from a locked phone: what ended long ago makes no sound.
      if (at == null || Date.now() - at > LATE_MS) return 0;
      return ticked && isComplete(after, asks[dayIndex] ?? [], position) ? 2 : 1;
    },
    [act, asks],
  );

  const finish = useCallback(
    (dayIndex: number, markRest: boolean) => {
      const now = Date.now();
      const cur = ref.current;
      const before = cur.sessions[dayIndex];
      const day = days[dayIndex];
      if (!before || !day) return null;
      const session = workoutStep(before, { type: "finish", markRest, now }, asks[dayIndex]);
      const meta = { id: before.id ?? recordId(), dayNumber: dayIndex + 1, dayTitle: day.title };
      const entry = finishEntry(session, asks[dayIndex], meta, endedAt(before, now));
      const log = entry && !preview ? addLogEntry(cur.log, entry) : cur.log;
      if (entry && !preview) {
        writeWorkoutLog(scope, log);
        onRecordRef.current?.(entry);
      } else account?.drop(before, dayIndex + 1);
      memory.current.kept.delete(dayIndex + 1);
      removeStoredWorkout(scope, dayIndex + 1);
      const sessions = { ...cur.sessions };
      delete sessions[dayIndex];
      commit({ ...cur, sessions, log, unkept: unkept(), pickedUp: without(cur.pickedUp, dayIndex) });
      return entry;
    },
    [days, asks, scope, preview, account, commit],
  );

  const discard = useCallback(
    (dayIndex: number) => {
      const before = ref.current.sessions[dayIndex];
      const day = daysNow[dayIndex];
      if (!before || !day) return null;
      const dayNumber = dayIndex + 1;
      const put = (session: WorkoutSession | null) => {
        const sessions = { ...ref.current.sessions };
        if (session) sessions[dayIndex] = session;
        else delete sessions[dayIndex];
        commit({ ...ref.current, sessions, unkept: unkept(), pickedUp: without(ref.current.pickedUp, dayIndex) });
      };
      const gone = deletedSession(before, Date.now());
      memory.current.kept.delete(dayNumber);
      removeStoredWorkout(scope, dayNumber);
      put(null);
      if (before.id) account?.discard(before, { dayNumber, raw: serializeSession(gone, day.print, day) });
      return () => {
        // Something new was begun on this day meanwhile: that one stays.
        const now = ref.current.sessions[dayIndex];
        if (now && worthKeeping(now)) return;
        const back = { ...before, changedAt: Math.max(Date.now(), (gone.changedAt ?? 0) + 1) };
        const raw = save(dayIndex, back);
        put(back);
        if (raw && back.id) account?.send({ dayNumber, raw });
      };
    },
    [daysNow, scope, account, commit, save],
  );

  const onPhone = useCallback((dayIndex: number) => !state.unkept.has(dayIndex), [state.unkept]);
  const welcomed = useCallback((dayIndex: number) => commit({ ...ref.current, pickedUp: without(ref.current.pickedUp, dayIndex) }), [commit]);

  return { ready: state.ready, log: state.log, asks, sessionFor, act, clock, finish, discard, onPhone, pickedUp: state.pickedUp, welcomed };
}
