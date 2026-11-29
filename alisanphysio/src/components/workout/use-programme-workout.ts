"use client";

/**
 * Workout mode INSIDE the programme list: the client side of lib/workout.
 * One hook per programme view owns
 * - the running workout (at most one per program: which day + its session),
 * - the program's log and the in-memory "<Day> done" card per day,
 * - a `now` clock for rendering, `ready` (storage was read),
 * - the strip's Finish / Discard panel and the one playing video of the run,
 * - one scroll request per flow step (the view performs it in a layout effect,
 *   in the same commit as the row change: iOS has no scroll anchoring).
 *
 * The server render and the first client render are browse mode: storage is
 * read in an effect after mount, only through ./workout-storage (a null scope,
 * the staff view-as-client, keeps everything in memory). Every action runs
 * workoutStep with Date.now() and is saved at once; also on pagehide and when
 * the page gets hidden. The next state is computed synchronously in the event
 * handler (a ref mirrors the state), so the scroll target and the finish
 * handling are decided in that same handler. No URL state, no history entries.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ViewDay } from "@/lib/programme-view";
import {
  DOUBLE_TAP_MS,
  addLogEntry,
  allRequiredTicked,
  currentPosition,
  dayFingerprint,
  exerciseAsk,
  finishEntry,
  isStale,
  newSession,
  removeLogEntry,
  singleDoneEntry,
  upNextDue,
  upNextView,
  workoutStep,
  type ExerciseAsk,
  type WorkoutAction,
  type WorkoutLogEntry,
  type WorkoutSession,
} from "@/lib/workout";
import { useWakeLock } from "./use-wake-lock";
import {
  readStoredWorkout,
  readWorkoutLog,
  removeLegacyWorkouts,
  removeStoredWorkout,
  writeStoredWorkout,
  writeWorkoutLog,
} from "./workout-storage";
import { todayEntryFor } from "./workout-text";

/** The running workout: its day (0-based index), that day's fingerprint, the session. */
export interface WorkoutRun {
  dayIndex: number;
  fp: string;
  session: WorkoutSession;
}

export type WorkoutPanel = "finish" | "discard" | null;

/** What the view scrolls to: a row (block start), the open row's Up next card (nearest), or a day's heading. */
export type WorkoutScrollTarget =
  | { type: "row"; dayIndex: number; position: number }
  | { type: "card" }
  | { type: "status"; dayIndex: number };

export interface WorkoutScrollRequest {
  seq: number;
  target: WorkoutScrollTarget;
}

/** The flow actions the list sends (the hook stamps them with Date.now()). */
export type WorkoutInput =
  | { type: "open"; position: number | null }
  | { type: "hold" }
  | { type: "next" }
  | { type: "skipOptional"; position: number }
  | { type: "unhide"; position: number }
  | { type: "acceptOptional"; position: number }
  | { type: "finish" };

interface State {
  ready: boolean;
  now: number;
  run: WorkoutRun | null;
  log: WorkoutLogEntry[];
  /** The "<Day> done" card per day index, for this visit only. */
  done: Record<number, WorkoutLogEntry>;
  panel: WorkoutPanel;
  /** The run day's row whose video plays (its thumbnail was tapped), or null. */
  playing: number | null;
  scroll: WorkoutScrollRequest | null;
}

const INITIAL: State = { ready: false, now: 0, run: null, log: [], done: {}, panel: null, playing: null, scroll: null };

/** A running timer or a counting Up next card re-renders 4× a second; otherwise the strip's minutes every 15 s. */
const FAST_MS = 250;
const SLOW_MS = 15_000;
/** The ring vibrates only when its target was reached a moment ago (not on return to a hidden tab). */
const VIBRATE_WINDOW_MS = 1500;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(onChange: () => void) {
  const query = typeof window !== "undefined" ? window.matchMedia?.(REDUCED_MOTION) : undefined;
  if (!query) return () => {};
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}
const reducedMotionNow = () => Boolean(window.matchMedia?.(REDUCED_MOTION).matches);

function vibrateOnce() {
  try {
    if (typeof document !== "undefined" && document.visibilityState === "visible") navigator.vibrate?.(200);
  } catch {
    /* no vibration on this device */
  }
}

const scrollTo = (cur: State, target: WorkoutScrollTarget): WorkoutScrollRequest => ({
  seq: (cur.scroll?.seq ?? 0) + 1,
  target,
});

/** `patch` changes something in `cur`. */
const changes = (cur: State, patch: Partial<State> | undefined): patch is Partial<State> =>
  Boolean(patch) && Object.entries(patch as Partial<State>).some(([key, value]) => cur[key as keyof State] !== value);

const removeKey = <T>(record: Record<number, T>, key: number): Record<number, T> => {
  if (!(key in record)) return record;
  const out = { ...record };
  delete out[key];
  return out;
};

export interface ProgrammeWorkout {
  /** Storage was read (log-based text renders only from here on). */
  ready: boolean;
  now: number;
  run: WorkoutRun | null;
  log: WorkoutLogEntry[];
  panel: WorkoutPanel;
  playing: number | null;
  scroll: WorkoutScrollRequest | null;
  /** prefers-reduced-motion: no fill, no automatic move. */
  reducedMotion: boolean;
  /** Per day: lib/workout's asks of its exercises. */
  asks: readonly (readonly ExerciseAsk[])[];
  /** The day's "<Day> done" card (this visit), or null. */
  doneFor: (dayIndex: number) => WorkoutLogEntry | null;
  /** The newest log entry of a day ("Last done …"), or null. */
  lastFor: (dayIndex: number) => WorkoutLogEntry | null;
  /** A one-exercise day: the log has an entry for it dated today. */
  doneToday: (dayIndex: number) => boolean;
  start: (dayIndex: number) => void;
  act: (input: WorkoutInput) => void;
  /** A tick button (ignored within DOUBLE_TAP_MS of the previous tick / ring / Next exercise tap). */
  tick: (position: number, box: number) => void;
  ring: (position: number) => void;
  /** The card's Next exercise (or the end of its countdown). */
  next: () => void;
  /** Any interaction outside the Up next card; a pointer right after a tap (a double tap) does not count. */
  hold: (kind: "pointer" | "other") => void;
  /** The run day's thumbnail: open the row and play its video. */
  play: (position: number) => void;
  /** The run day's row head: open it, or close the open one. */
  toggle: (position: number) => void;
  /** The strip's button and "Go back to it": the open row, else open currentPosition; scroll to it. */
  jump: () => void;
  /** The strip's Finish: at once when everything required is ticked, else the panel. */
  askFinish: () => void;
  setPanel: (panel: WorkoutPanel) => void;
  discard: () => void;
  /** A one-exercise day's "Mark as done today" / "Done today". */
  toggleDoneToday: (dayIndex: number) => void;
  /** Leaving the run day's tab: close the panel, stop the video. */
  resetUi: () => void;
}

export function useProgrammeWorkout({ days, scope }: { days: ViewDay[]; scope: string | null }): ProgrammeWorkout {
  const asks = useMemo(() => days.map((day) => day.exercises.map(exerciseAsk)), [days]);
  const fps = useMemo(() => days.map((day) => dayFingerprint(day.exercises.map((e) => e.name))), [days]);
  const [state, setState] = useState<State>(INITIAL);
  /** The latest state, for the handlers (they compute the next state synchronously). */
  const stateRef = useRef<State>(INITIAL);
  /** The last tick / ring / Next exercise tap (the double tap guard). */
  const tapAtRef = useRef(0);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, reducedMotionNow, () => false);
  const { requestWakeLock, releaseWakeLock } = useWakeLock(state.run !== null);

  const commit = useCallback((next: State) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const meta = useCallback(
    (dayIndex: number) => ({ dayNumber: dayIndex + 1, dayTitle: days[dayIndex]?.title ?? "" }),
    [days],
  );

  /** The run is over (Finish, the last Up next, an auto-finish): log entry, done card, scroll to it. */
  const finishRun = useCallback(
    (cur: State, run: WorkoutRun, session: WorkoutSession, now: number) => {
      const entry = finishEntry(session, asks[run.dayIndex] ?? [], meta(run.dayIndex), session.finishedAt ?? now);
      removeStoredWorkout(scope, run.dayIndex + 1);
      releaseWakeLock();
      let { log, done } = cur;
      if (entry) {
        log = addLogEntry(log, entry);
        writeWorkoutLog(scope, log);
        done = { ...done, [run.dayIndex]: entry };
      }
      commit({
        ...cur,
        now,
        run: null,
        log,
        done,
        panel: null,
        playing: null,
        scroll: scrollTo(cur, { type: "status", dayIndex: run.dayIndex }),
      });
    },
    [asks, meta, scope, releaseWakeLock, commit],
  );

  /**
   * One lib action on the running session: save it, decide the scroll (a new
   * open row → its top; a new Up next card → into view), vibrate when the
   * ring reached its target just now, or finish.
   */
  const step = useCallback(
    (action: WorkoutAction, extra?: (cur: State, session: WorkoutSession) => Partial<State>) => {
      const cur = stateRef.current;
      const run = cur.run;
      if (!run) return;
      const dayAsks = asks[run.dayIndex] ?? [];
      const prev = run.session;
      const session = workoutStep(prev, action, dayAsks);
      if (session === prev) {
        const patch = extra?.(cur, session);
        if (changes(cur, patch)) commit({ ...cur, ...patch, now: action.now });
        else if (action.type === "clock" && action.now !== cur.now) commit({ ...cur, now: action.now });
        return;
      }
      if (session.finishedAt !== null) {
        finishRun(cur, run, session, action.now);
        return;
      }
      writeStoredWorkout(scope, run.dayIndex + 1, session, run.fp);

      // The ring's timer ticked its unit by itself (not a tick by hand).
      const timer = prev.timer;
      if (timer && timer.since !== null && !timer.targetTicked && action.type !== "tick") {
        const position = timer.position;
        if ((session.ticks[position] ?? 0) > (prev.ticks[position] ?? 0)) {
          const lowMs = Math.max(0, (dayAsks[position]?.lowSec ?? 0) * 1000);
          const reachedAt = timer.since + Math.max(0, lowMs - timer.baseMs);
          if (action.now - reachedAt < VIBRATE_WINDOW_MS) vibrateOnce();
        }
      }

      let scroll = cur.scroll;
      const openChanged = session.open !== prev.open;
      if (openChanged && session.open !== null) {
        scroll = scrollTo(cur, { type: "row", dayIndex: run.dayIndex, position: session.open });
      } else if (
        session.upNext &&
        (!prev.upNext || prev.upNext.startedAt !== session.upNext.startedAt || prev.upNext.from !== session.upNext.from) &&
        upNextView(session, dayAsks)
      ) {
        scroll = scrollTo(cur, { type: "card" });
      }
      const base: State = {
        ...cur,
        now: action.now,
        run: { ...run, session },
        scroll,
        playing: openChanged ? null : cur.playing,
      };
      commit({ ...base, ...extra?.(base, session) });
    },
    [asks, scope, commit, finishRun],
  );

  const act = useCallback(
    (input: WorkoutInput) => {
      const now = Date.now();
      // A tap that moves the flow (Do it, Skip today, Go back to, Undo, Finish): a
      // quick second tap must not land on the next row's first tick box.
      if (input.type !== "hold") tapAtRef.current = now;
      step({ ...input, now } as WorkoutAction);
    },
    [step],
  );

  // --- storage: read after mount, saved on the way out ------------------------

  useEffect(() => {
    const cur = stateRef.current;
    if (cur.ready) {
      // The days changed after mount (a refresh): keep the running workout only if its day did not change.
      if (cur.run && fps[cur.run.dayIndex] !== cur.run.fp) {
        removeStoredWorkout(scope, cur.run.dayIndex + 1);
        releaseWakeLock();
        commit({ ...cur, run: null, panel: null, playing: null });
      }
      return;
    }
    removeLegacyWorkouts(scope);
    const now = Date.now();
    let log = readWorkoutLog(scope);
    let logChanged = false;
    const found: WorkoutRun[] = [];
    days.forEach((day, i) => {
      // A day with one exercise has no workout mode.
      if (day.exercises.length < 2) return;
      const session = readStoredWorkout(scope, i + 1, fps[i], asks[i]);
      if (session) found.push({ dayIndex: i, fp: fps[i], session });
    });
    // Auto-close: written to the log as of its last tick (nothing ticked: just dropped).
    const close = (r: WorkoutRun) => {
      const entry = finishEntry(r.session, asks[r.dayIndex], meta(r.dayIndex), r.session.lastTickAt);
      if (entry) {
        log = addLogEntry(log, entry);
        logChanged = true;
      }
      removeStoredWorkout(scope, r.dayIndex + 1);
    };
    const fresh = found.filter((r) => {
      if (!isStale(r.session, now)) return true;
      close(r);
      return false;
    });
    // One running workout per program: the most recent one stays.
    fresh.sort((a, b) => b.session.lastTickAt - a.session.lastTickAt);
    fresh.slice(1).forEach(close);
    if (logChanged) writeWorkoutLog(scope, log);

    let run: WorkoutRun | null = fresh[0] ?? null;
    if (run) {
      // A running timer continues from its timestamps.
      const session = workoutStep(run.session, { type: "clock", now }, asks[run.dayIndex]);
      if (session !== run.session) writeStoredWorkout(scope, run.dayIndex + 1, session, run.fp);
      run = { ...run, session };
      // No gesture here, so it may be refused; useWakeLock asks again on the next pointerdown.
      requestWakeLock();
    }
    // Reading the phone's storage is the external system this effect syncs from.
    commit({ ...cur, ready: true, now, log, run });
  }, [scope, days, asks, fps, meta, commit, requestWakeLock, releaseWakeLock]);

  useEffect(() => {
    const save = () => {
      const run = stateRef.current.run;
      if (run) writeStoredWorkout(scope, run.dayIndex + 1, run.session, run.fp);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") save();
      // Back from a locked phone: the timer catches up at once.
      else if (stateRef.current.run) step({ type: "clock", now: Date.now() });
    };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [scope, step]);

  // --- the clock: a running timer, a counting card, the strip's minutes --------

  const run = state.run;
  const fast = useMemo(() => {
    if (!run) return false;
    const session = run.session;
    if (session.timer && session.timer.since !== null) return true;
    const view = upNextView(session, asks[run.dayIndex] ?? []);
    return Boolean(view?.counts && session.upNext && !session.upNext.held && !reducedMotion);
  }, [run, asks, reducedMotion]);
  const running = run !== null;

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const cur = stateRef.current.run;
      if (!cur) return;
      const now = Date.now();
      if (!reducedMotion && upNextDue(cur.session, asks[cur.dayIndex] ?? [], now)) step({ type: "next", now });
      else step({ type: "clock", now });
    }, fast ? FAST_MS : SLOW_MS);
    return () => window.clearInterval(id);
  }, [running, fast, reducedMotion, asks, step]);

  // --- the actions ------------------------------------------------------------

  const start = useCallback(
    (dayIndex: number) => {
      // First, synchronously inside the Start tap: the browser still sees the gesture.
      requestWakeLock();
      const cur = stateRef.current;
      if (cur.run && cur.run.dayIndex !== dayIndex) return;
      const dayAsks = asks[dayIndex] ?? [];
      if (dayAsks.length < 2) return;
      const now = Date.now();
      // A double tap on Start must not tick the first row (it scrolls under the finger).
      tapAtRef.current = now;
      const session = newSession(dayAsks, now);
      const fp = fps[dayIndex];
      writeStoredWorkout(scope, dayIndex + 1, session, fp);
      commit({
        ...cur,
        now,
        run: { dayIndex, fp, session },
        done: removeKey(cur.done, dayIndex),
        panel: null,
        playing: null,
        scroll: scrollTo(cur, { type: "row", dayIndex, position: session.open ?? 0 }),
      });
    },
    [asks, fps, scope, commit, requestWakeLock],
  );

  const tick = useCallback(
    (position: number, box: number) => {
      const now = Date.now();
      if (now - tapAtRef.current < DOUBLE_TAP_MS) return;
      tapAtRef.current = now;
      step({ type: "tick", position, box, now }, () => ({ panel: null }));
    },
    [step],
  );

  const ring = useCallback(
    (position: number) => {
      const now = Date.now();
      tapAtRef.current = now;
      step({ type: "ring", position, now });
    },
    [step],
  );

  const next = useCallback(() => {
    const now = Date.now();
    tapAtRef.current = now;
    step({ type: "next", now });
  }, [step]);

  const hold = useCallback(
    (kind: "pointer" | "other") => {
      const now = Date.now();
      if (kind === "pointer" && now - tapAtRef.current < DOUBLE_TAP_MS) return;
      step({ type: "hold", now });
    },
    [step],
  );

  const play = useCallback(
    (position: number) => {
      const cur = stateRef.current;
      if (!cur.run) return;
      if (cur.run.session.open === position) {
        if (cur.playing !== position) commit({ ...cur, playing: position });
        return;
      }
      step({ type: "open", position, now: Date.now() }, () => ({ playing: position }));
    },
    [step, commit],
  );

  const toggle = useCallback(
    (position: number) => {
      const cur = stateRef.current;
      if (!cur.run) return;
      step({ type: "open", position: cur.run.session.open === position ? null : position, now: Date.now() });
    },
    [step],
  );

  const jump = useCallback(() => {
    const cur = stateRef.current;
    const run = cur.run;
    if (!run) return;
    const session = run.session;
    if (session.open !== null) {
      commit({ ...cur, scroll: scrollTo(cur, { type: "row", dayIndex: run.dayIndex, position: session.open }) });
      return;
    }
    const position = currentPosition(session, asks[run.dayIndex] ?? []);
    if (position === null) {
      commit({ ...cur, scroll: scrollTo(cur, { type: "status", dayIndex: run.dayIndex }) });
      return;
    }
    step({ type: "open", position, now: Date.now() });
  }, [asks, commit, step]);

  const askFinish = useCallback(() => {
    const cur = stateRef.current;
    const run = cur.run;
    if (!run) return;
    if (allRequiredTicked(run.session, asks[run.dayIndex] ?? [])) step({ type: "finish", now: Date.now() });
    else commit({ ...cur, panel: cur.panel ? null : "finish" });
  }, [asks, commit, step]);

  const setPanel = useCallback(
    (panel: WorkoutPanel) => {
      const cur = stateRef.current;
      if (cur.panel !== panel) commit({ ...cur, panel });
    },
    [commit],
  );

  const discard = useCallback(() => {
    const cur = stateRef.current;
    const run = cur.run;
    if (!run) return;
    removeStoredWorkout(scope, run.dayIndex + 1);
    releaseWakeLock();
    commit({
      ...cur,
      now: Date.now(),
      run: null,
      panel: null,
      playing: null,
      scroll: scrollTo(cur, { type: "status", dayIndex: run.dayIndex }),
    });
  }, [scope, releaseWakeLock, commit]);

  const toggleDoneToday = useCallback(
    (dayIndex: number) => {
      const now = Date.now();
      if (now - tapAtRef.current < DOUBLE_TAP_MS) return;
      tapAtRef.current = now;
      const cur = stateRef.current;
      const today = todayEntryFor(cur.log, dayIndex + 1, now);
      let log: WorkoutLogEntry[];
      let done: Record<number, WorkoutLogEntry>;
      let scroll = cur.scroll;
      if (today) {
        log = removeLogEntry(cur.log, today);
        done = removeKey(cur.done, dayIndex);
      } else {
        const entry = singleDoneEntry(meta(dayIndex), now);
        log = addLogEntry(cur.log, entry);
        done = { ...cur.done, [dayIndex]: entry };
        scroll = scrollTo(cur, { type: "status", dayIndex });
      }
      writeWorkoutLog(scope, log);
      commit({ ...cur, now, log, done, scroll });
    },
    [meta, scope, commit],
  );

  const resetUi = useCallback(() => {
    const cur = stateRef.current;
    if (cur.panel !== null || cur.playing !== null) commit({ ...cur, panel: null, playing: null });
  }, [commit]);

  const { log, done, now } = state;
  const doneFor = useCallback((dayIndex: number) => done[dayIndex] ?? null, [done]);
  const lastFor = useCallback((dayIndex: number) => log.find((e) => e.dayNumber === dayIndex + 1) ?? null, [log]);
  const doneToday = useCallback(
    (dayIndex: number) => state.ready && todayEntryFor(log, dayIndex + 1, now) !== null,
    [state.ready, log, now],
  );

  return {
    ready: state.ready,
    now,
    run,
    log,
    panel: state.panel,
    playing: state.playing,
    scroll: state.scroll,
    reducedMotion,
    asks,
    doneFor,
    lastFor,
    doneToday,
    start,
    act,
    tick,
    ring,
    next,
    hold,
    play,
    toggle,
    jump,
    askFinish,
    setPanel,
    discard,
    toggleDoneToday,
    resetUi,
  };
}
