"use client";

/**
 * Workout mode INSIDE the programme list: the client side of lib/workout.
 * One hook per programme view owns
 * - the running workout (at most one per program: which day + its session),
 * - the program's log and the in-memory "<Day> done" card per day,
 * - a `now` clock for rendering, `ready` (storage was read),
 * - the strip's Finish / Discard panel,
 * - one scroll request per flow step (the view performs it in a layout effect,
 *   in the same commit as the row change: iOS has no scroll anchoring).
 *
 * The Up next countdown: the card pauses and resumes it (pauseUpNext /
 * resumeUpNext: at least half on screen and the page visible); it stops for
 * good on Not yet, How to do it, the Finish panel, another row or an untick.
 * Scrolling or touching the page never stops it. A row's video mounts as soon
 * as the row opens (components/youtube-embed plays and pauses itself).
 *
 * The double tap guard (DOUBLE_TAP_MS): a tap that changes what sits under the
 * finger (a tick, a row head or thumbnail, the quick tick circle, Not yet,
 * Next exercise, Start, the flow links) makes the next such tap within 600 ms
 * a no-op. The card's pause / resume are not taps and never touch it.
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
  scroll: WorkoutScrollRequest | null;
}

const INITIAL: State = { ready: false, now: 0, run: null, log: [], done: {}, panel: null, scroll: null };

/** A running timer or a running (not paused) Up next countdown re-renders 4× a second; otherwise the strip's minutes every 15 s. */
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
  /** A tick button (double tap guarded). */
  tick: (position: number, box: number) => void;
  /** The circle of a collapsed row: all its units, or none (double tap guarded; no open, no card, no scroll). */
  quickTick: (position: number) => void;
  ring: (position: number) => void;
  /**
   * The card's main button (double tap guarded): Next exercise, or Finish and
   * save on a last-done / leftover card (lib's next finishes when nothing is
   * left below).
   */
  next: () => void;
  /** The card's Not yet: the countdown stops for good (double tap guarded, so a quick second tap does not land on the main button). */
  notYet: () => void;
  /** The card went below half on screen or the page was hidden (not a tap: the guard is untouched). */
  pauseUpNext: () => void;
  /** The card is at least half on screen again and the page visible (not a tap). */
  resumeUpNext: () => void;
  /** The run day's thumbnail: open that row (never closes it; double tap guarded). */
  open: (position: number) => void;
  /** The run day's row head: open it, or close the open one (double tap guarded). */
  toggle: (position: number) => void;
  /** The strip's button and "Go back to it": the open row, else open currentPosition; scroll to it. */
  jump: () => void;
  /** The strip's Finish: at once when everything required is ticked, else the panel (opening it holds the card). */
  askFinish: () => void;
  /** The panel's Finish and save; `markRest` = its "Also mark the other N as done" checkbox. */
  finishSave: (markRest: boolean) => void;
  /** Open (holds the card) or close the strip's panel. */
  setPanel: (panel: WorkoutPanel) => void;
  discard: () => void;
  /** A one-exercise day's "Mark as done today" / "Done today". */
  toggleDoneToday: (dayIndex: number) => void;
  /** Leaving the run day's tab: close the panel. */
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
  /** The Finish panel's checkbox while its Finish and save runs (one synchronous step). */
  const markRestRef = useRef(false);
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
      const entry = finishEntry(session, asks[run.dayIndex] ?? [], meta(run.dayIndex), session.finishedAt ?? now, {
        markRest: markRestRef.current,
      });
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
        // A card that appeared (or restarted) with this action, not a pause / resume / circle.
        session.upNext &&
        session.upNext !== prev.upNext &&
        session.upNext.spentMs === 0 &&
        session.upNext.since === action.now &&
        action.type !== "resumeUpNext" &&
        action.type !== "pauseUpNext" &&
        action.type !== "quickTick" &&
        upNextView(session, dayAsks)
      ) {
        scroll = scrollTo(cur, { type: "card" });
      }
      const base: State = { ...cur, now: action.now, run: { ...run, session }, scroll };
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
        commit({ ...cur, run: null, panel: null });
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
    const up = session.upNext;
    // A paused card (off screen, page hidden) does not tick.
    if (!up || up.held || up.since === null || reducedMotion) return false;
    return Boolean(upNextView(session, asks[run.dayIndex] ?? [])?.counts);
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
        scroll: scrollTo(cur, { type: "row", dayIndex, position: session.open ?? 0 }),
      });
    },
    [asks, fps, scope, commit, requestWakeLock],
  );

  /** The double tap guard: the tap's time, or null when it comes within DOUBLE_TAP_MS of the previous guarded tap. */
  const guardedTap = useCallback((): number | null => {
    const now = Date.now();
    if (now - tapAtRef.current < DOUBLE_TAP_MS) return null;
    tapAtRef.current = now;
    return now;
  }, []);

  const tick = useCallback(
    (position: number, box: number) => {
      const now = guardedTap();
      if (now !== null) step({ type: "tick", position, box, now }, () => ({ panel: null }));
    },
    [guardedTap, step],
  );

  const quickTick = useCallback(
    (position: number) => {
      const now = guardedTap();
      if (now !== null) step({ type: "quickTick", position, now }, () => ({ panel: null }));
    },
    [guardedTap, step],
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
    const now = guardedTap();
    if (now !== null) step({ type: "next", now });
  }, [guardedTap, step]);

  const notYet = useCallback(() => {
    const now = guardedTap();
    if (now !== null) step({ type: "hold", now });
  }, [guardedTap, step]);

  const pauseUpNext = useCallback(() => step({ type: "pauseUpNext", now: Date.now() }), [step]);
  const resumeUpNext = useCallback(() => step({ type: "resumeUpNext", now: Date.now() }), [step]);

  const open = useCallback(
    (position: number) => {
      if (!stateRef.current.run) return;
      const now = guardedTap();
      if (now !== null) step({ type: "open", position, now });
    },
    [guardedTap, step],
  );

  const toggle = useCallback(
    (position: number) => {
      const run = stateRef.current.run;
      if (!run) return;
      // A quick second tap (the head moves into the thumbnail's place as the row opens) must not close it again.
      const now = guardedTap();
      if (now !== null) step({ type: "open", position: run.session.open === position ? null : position, now });
    },
    [guardedTap, step],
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

  const setPanel = useCallback(
    (panel: WorkoutPanel) => {
      const cur = stateRef.current;
      if (cur.panel === panel) return;
      // Opening the panel stops the Up next countdown for good.
      if (panel !== null && cur.run) step({ type: "hold", now: Date.now() }, () => ({ panel }));
      else commit({ ...cur, panel });
    },
    [commit, step],
  );

  const askFinish = useCallback(() => {
    const cur = stateRef.current;
    const run = cur.run;
    if (!run) return;
    if (allRequiredTicked(run.session, asks[run.dayIndex] ?? [])) step({ type: "finish", now: Date.now() });
    else setPanel(cur.panel ? null : "finish");
  }, [asks, step, setPanel]);

  const finishSave = useCallback(
    (markRest: boolean) => {
      markRestRef.current = markRest;
      try {
        act({ type: "finish" });
      } finally {
        markRestRef.current = false;
      }
    },
    [act],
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
    if (cur.panel !== null) commit({ ...cur, panel: null });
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
    scroll: state.scroll,
    reducedMotion,
    asks,
    doneFor,
    lastFor,
    doneToday,
    start,
    act,
    tick,
    quickTick,
    ring,
    next,
    notYet,
    pauseUpNext,
    resumeUpNext,
    open,
    toggle,
    jump,
    askFinish,
    finishSave,
    setPanel,
    discard,
    toggleDoneToday,
    resetUi,
  };
}
