"use client";

/**
 * The client side of lib/workout for one program: a session per day and the
 * log of finished workouts. The phone's storage is the truth: every step is
 * saved at once, and it is read after mount (the server and the first client
 * render show untouched days), when the page comes back to the front and when
 * another tab wrote to it. So an old tab never brings back what is finished.
 * A null scope (the staff "view as client" preview) keeps everything in memory.
 *
 * The next state is computed in the event handler itself (a ref mirrors the
 * state), so a caller can act on the result right away.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ViewDay } from "@/lib/programme-view";
import {
  addLogEntry,
  dayFingerprint,
  endedAt,
  exerciseAsk,
  finishEntry,
  isStale,
  isStarted,
  mergeLogs,
  newSession,
  serializeSession,
  isComplete,
  workoutStep,
  type ExerciseAsk,
  type WorkoutInput,
  type WorkoutLogEntry,
  type WorkoutSession,
} from "@/lib/workout";
import { takeUp, type DayNow } from "@/lib/workout-keep";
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
}

const NONE: readonly WorkoutLogEntry[] = [];

/** Started, or an exercise was skipped. */
const worthKeeping = (s: WorkoutSession) => isStarted(s) || s.skipped.some(Boolean);

export function useDayWorkouts({
  days,
  scope,
  known = NONE,
  onRecord,
}: {
  days: ViewDay[];
  scope: string | null;
  /** The program's workouts the server has: another phone's, or from before signing out. */
  known?: readonly WorkoutLogEntry[];
  /** A workout was written down. */
  onRecord?: (entry: WorkoutLogEntry) => void;
}): DayWorkouts {
  const asks = useMemo(() => days.map((day) => day.exercises.map(exerciseAsk)), [days]);
  const daysNow = useMemo(
    () => days.map((day, i): DayNow => ({ title: day.title, print: dayFingerprint(day.exercises.map((e) => e.planned ?? e.name)), asks: asks[i] })),
    [days, asks],
  );
  const untouched = useMemo(() => asks.map((a) => newSession(a)), [asks]);
  const [state, setState] = useState<State>({ ready: false, sessions: {}, log: [] });
  const ref = useRef(state);
  /** By day number: what the phone's storage did not take (private mode, full, the preview). */
  const memory = useRef({ scope, kept: new Map<number, string>() });
  const onRecordRef = useRef(onRecord);
  useEffect(() => {
    onRecordRef.current = onRecord;
  }, [onRecord]);

  const commit = useCallback((next: State) => {
    ref.current = next;
    setState(next);
  }, []);

  const save = useCallback(
    (dayIndex: number, session: WorkoutSession) => {
      const day = daysNow[dayIndex];
      const { kept } = memory.current;
      const dayNumber = dayIndex + 1;
      kept.delete(dayNumber);
      if (!worthKeeping(session)) return removeStoredWorkout(scope, dayNumber);
      const raw = serializeSession(session, day.print, day);
      if (!writeStoredWorkout(scope, dayNumber, raw)) kept.set(dayNumber, raw);
    },
    [scope, daysNow],
  );

  /** Reads the phone again; what was forgotten, or lost its day, is written down. */
  const refresh = useCallback(() => {
    if (memory.current.scope !== scope) {
      memory.current = { scope, kept: new Map() };
      ref.current = { ready: false, sessions: {}, log: [] };
    }
    const { kept } = memory.current;
    const now = Date.now();
    const stored = new Map(readStoredWorkouts(scope).map(({ dayNumber, raw }) => [dayNumber, raw]));
    for (const [dayNumber, raw] of kept) stored.set(dayNumber, raw);
    const { sessions, closed, stay } = takeUp([...stored].map(([dayNumber, raw]) => ({ dayNumber, raw })), daysNow, now, recordId);
    for (const dayNumber of stored.keys()) {
      if (stay.has(dayNumber)) continue;
      kept.delete(dayNumber);
      removeStoredWorkout(scope, dayNumber);
    }
    let log = mergeLogs(mergeLogs(readWorkoutLog(scope), known), ref.current.log);
    for (const entry of closed) log = addLogEntry(log, entry);
    if (closed.length) writeWorkoutLog(scope, log);
    for (const key of Object.keys(sessions)) {
      const i = Number(key);
      if (!stay.has(i + 1)) save(i, sessions[i]);
      sessions[i] = workoutStep(sessions[i], { type: "clock", now }, asks[i]);
    }
    commit({ ready: true, sessions, log });
    for (const entry of closed) onRecordRef.current?.(entry);
  }, [scope, daysNow, asks, known, commit, save]);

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
      if (isStarted(after) && after.id === null) after = { ...after, id: recordId() };
      save(dayIndex, after);
      commit({ ...cur, sessions: { ...cur.sessions, [dayIndex]: after } });
      return after;
    },
    [asks, untouched, refresh, save, commit],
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
      const log = entry ? addLogEntry(cur.log, entry) : cur.log;
      if (entry) {
        writeWorkoutLog(scope, log);
        onRecordRef.current?.(entry);
      }
      memory.current.kept.delete(dayIndex + 1);
      removeStoredWorkout(scope, dayIndex + 1);
      const sessions = { ...cur.sessions };
      delete sessions[dayIndex];
      commit({ ...cur, sessions, log });
      return entry;
    },
    [days, asks, scope, commit],
  );

  return { ready: state.ready, log: state.log, asks, sessionFor, act, clock, finish };
}
