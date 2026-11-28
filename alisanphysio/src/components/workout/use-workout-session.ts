"use client";

/**
 * One day's workout session: a reducer over lib/workout's workoutStep, the
 * clock the screen renders with, and its persistence (components/workout/
 * workout-storage, the only file that touches localStorage).
 *
 * - Storage is read only after mount, so the server and the first client
 *   render agree (the Start button); `ready` turns true once it was read.
 * - Saved after every action, on pagehide and when the page gets hidden;
 *   removed once the finish screen is reached. A null scope keeps it in
 *   memory only (the helper never touches storage then).
 * - `now` lives in the same state: every action stamps it, and `tick()`
 *   advances it (the ring timer re-renders from timestamps, never from a
 *   counter, so a hidden tab or a locked phone never drifts).
 */
import { useCallback, useEffect, useMemo, useReducer } from "react";
import {
  dayFingerprint,
  exerciseAsk,
  newSession,
  workoutStep,
  type ExerciseAsk,
  type WorkoutAction,
  type WorkoutSession,
} from "@/lib/workout";
import type { ViewDay } from "@/lib/programme-view";
import { readStoredSession, removeStoredSession, writeStoredSession } from "./workout-storage";

/** A workout action without its timestamp (the hook stamps it with Date.now()). */
export type StepInput = WorkoutAction extends infer A ? (A extends WorkoutAction ? Omit<A, "now"> : never) : never;

interface State {
  session: WorkoutSession | null;
  now: number;
  /** Storage was read (or skipped for a null scope). */
  ready: boolean;
}

type Msg =
  | { type: "step"; action: WorkoutAction; asks: readonly ExerciseAsk[] }
  | { type: "set"; session: WorkoutSession | null; now: number }
  | { type: "tick"; now: number };

const INITIAL: State = { session: null, now: 0, ready: false };

function reducer(state: State, msg: Msg): State {
  switch (msg.type) {
    case "step": {
      const session = state.session ? workoutStep(state.session, msg.action, msg.asks) : null;
      if (session === state.session && msg.action.now === state.now) return state;
      return { ...state, session, now: msg.action.now };
    }
    case "set":
      return { session: msg.session, now: msg.now, ready: true };
    case "tick":
      return msg.now === state.now ? state : { ...state, now: msg.now };
    default:
      return state;
  }
}

export interface WorkoutSessionApi {
  asks: readonly ExerciseAsk[];
  session: WorkoutSession | null;
  now: number;
  ready: boolean;
  step: (input: StepInput) => void;
  /** A new session from the first exercise (the START screen's Start). */
  begin: () => void;
  /** Forget the session, in memory and in storage (Start over, after the finish screen). */
  clear: () => void;
  /** Advance the clock to Date.now(). */
  tick: () => void;
}

export function useWorkoutSession({
  day,
  dayNumber,
  scope,
}: {
  day: ViewDay;
  dayNumber: number;
  scope: string | null;
}): WorkoutSessionApi {
  const asks = useMemo(() => day.exercises.map(exerciseAsk), [day.exercises]);
  const fingerprint = useMemo(() => dayFingerprint(day.exercises.map((e) => e.name)), [day.exercises]);
  const total = day.exercises.length;
  const [state, dispatch] = useReducer(reducer, INITIAL);

  // localStorage exists only in the browser, so the stored session is read after hydration.
  useEffect(() => {
    const now = Date.now();
    const session = total > 0 ? readStoredSession(scope, dayNumber, { fingerprint, total, now }) : null;
    dispatch({ type: "set", session, now });
  }, [scope, dayNumber, fingerprint, total]);

  // After every action: keep it, or forget it once the finish screen is reached.
  useEffect(() => {
    const session = state.session;
    if (!state.ready || !session) return;
    if (session.finishedAt !== null) removeStoredSession(scope, dayNumber);
    else writeStoredSession(scope, dayNumber, session, fingerprint);
  }, [state.ready, state.session, scope, dayNumber, fingerprint]);

  // Leaving the page or locking the phone: keep the latest state too.
  useEffect(() => {
    const session = state.session;
    if (!state.ready || !session || session.finishedAt !== null) return;
    const save = () => writeStoredSession(scope, dayNumber, session, fingerprint);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") save();
    };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [state.ready, state.session, scope, dayNumber, fingerprint]);

  const step = useCallback(
    (input: StepInput) => dispatch({ type: "step", action: { ...input, now: Date.now() } as WorkoutAction, asks }),
    [asks],
  );
  const begin = useCallback(() => {
    const now = Date.now();
    dispatch({ type: "set", session: newSession(total, now), now });
  }, [total]);
  const clear = useCallback(() => {
    removeStoredSession(scope, dayNumber);
    dispatch({ type: "set", session: null, now: Date.now() });
  }, [scope, dayNumber]);
  const tick = useCallback(() => dispatch({ type: "tick", now: Date.now() }), []);

  return { asks, session: state.session, now: state.now, ready: state.ready, step, begin, clear, tick };
}

/**
 * Re-render every 250 ms while `active` (a running timer that hasn't reached
 * its upper bound), and at once when the page becomes visible again.
 */
export function useTicker(active: boolean, onTick: () => void) {
  useEffect(() => {
    if (!active) return;
    onTick();
    const id = window.setInterval(onTick, 250);
    const onVisibility = () => {
      if (document.visibilityState === "visible") onTick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active, onTick]);
}
