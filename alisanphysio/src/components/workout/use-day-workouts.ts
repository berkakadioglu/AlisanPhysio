"use client";

/**
 * The client side of lib/workout for one program: a session per day and the
 * log of finished workouts. The phone's storage is read once after mount (the
 * server and the first client render show untouched days), every step is saved
 * at once, and again when the page goes away. A null scope (the staff
 * "view as client" preview) keeps everything in memory.
 *
 * The next state is computed in the event handler itself (a ref mirrors the
 * state), so a caller can act on the result right away.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ViewDay } from "@/lib/programme-view";
import {
  addLogEntry,
  dayFingerprint,
  exerciseAsk,
  finishEntry,
  isStale,
  isStarted,
  mergeLogs,
  newSession,
  parseStoredSession,
  serializeSession,
  isComplete,
  workoutStep,
  type ExerciseAsk,
  type WorkoutInput,
  type WorkoutLogEntry,
  type WorkoutSession,
} from "@/lib/workout";
import {
  readStoredWorkout,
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

/** Worth keeping: started, or an optional exercise was skipped. */
const kept = (s: WorkoutSession) => isStarted(s) || s.skipped.some(Boolean);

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
  const prints = useMemo(() => days.map((day) => dayFingerprint(day.exercises.map((e) => e.planned ?? e.name))), [days]);
  const untouched = useMemo(() => asks.map((a) => newSession(a)), [asks]);
  const [state, setState] = useState<State>({ ready: false, sessions: {}, log: [] });
  const ref = useRef(state);
  /** The days `state.sessions` belong to. */
  const printsRef = useRef<string[]>([]);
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
      if (kept(session)) writeStoredWorkout(scope, dayIndex + 1, session, prints[dayIndex]);
      else removeStoredWorkout(scope, dayIndex + 1);
    },
    [scope, prints],
  );

  // Read the phone once; again when Alişan's save changed the days under an open page.
  useEffect(() => {
    removeLegacyWorkouts(scope);
    const now = Date.now();
    let log = mergeLogs(scope ? readWorkoutLog(scope) : ref.current.log, known);
    const closed: WorkoutLogEntry[] = [];
    const sessions: Record<number, WorkoutSession> = {};
    days.forEach((day, i) => {
      // An open page keeps what it shows; its ticks still have to fit today's sets.
      const open = printsRef.current[i] === prints[i] ? ref.current.sessions[i] : undefined;
      const stored = open
        ? parseStoredSession(serializeSession(open, prints[i]), prints[i], asks[i])
        : readStoredWorkout(scope, i + 1, prints[i], asks[i]);
      if (!stored) return;
      if (!isStale(stored, now)) {
        sessions[i] = workoutStep(stored, { type: "clock", now }, asks[i]);
        return;
      }
      // Forgotten for 12 hours: written down as of its last tick.
      const at = stored.lastTickAt ?? now;
      const entry = finishEntry(stored, asks[i], { id: recordId(), dayNumber: i + 1, dayTitle: day.title }, at);
      if (entry) {
        log = addLogEntry(log, entry);
        closed.push(entry);
      }
      removeStoredWorkout(scope, i + 1);
    });
    if (closed.length) writeWorkoutLog(scope, log);
    printsRef.current = prints;
    // The phone's storage is the outside world this effect reads from.
    commit({ ready: true, sessions, log });
    for (const entry of closed) onRecordRef.current?.(entry);
  }, [scope, days, asks, prints, known, commit]);

  useEffect(() => {
    const saveAll = () => {
      for (const [key, session] of Object.entries(ref.current.sessions)) {
        if (asks[Number(key)]?.length === session.ticks.length) save(Number(key), session);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") saveAll();
    };
    window.addEventListener("pagehide", saveAll);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", saveAll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [asks, save]);

  const sessionFor = useCallback(
    (dayIndex: number) => {
      const session = state.sessions[dayIndex];
      return session && session.ticks.length === asks[dayIndex]?.length ? session : untouched[dayIndex];
    },
    [state.sessions, asks, untouched],
  );

  const act = useCallback(
    (dayIndex: number, input: WorkoutInput) => {
      const cur = ref.current;
      const before = cur.sessions[dayIndex] ?? untouched[dayIndex];
      const after = workoutStep(before, { ...input, now: Date.now() } as Parameters<typeof workoutStep>[1], asks[dayIndex] ?? []);
      if (after === before) return before;
      save(dayIndex, after);
      commit({ ...cur, sessions: { ...cur.sessions, [dayIndex]: after } });
      return after;
    },
    [asks, untouched, save, commit],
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
      const entry = finishEntry(session, asks[dayIndex], { id: recordId(), dayNumber: dayIndex + 1, dayTitle: day.title }, now);
      const log = entry ? addLogEntry(cur.log, entry) : cur.log;
      if (entry) {
        writeWorkoutLog(scope, log);
        onRecordRef.current?.(entry);
      }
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
