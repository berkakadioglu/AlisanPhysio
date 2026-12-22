"use client";

/**
 * The finished workouts of programs that are not open, from this phone: the
 * week counts every program. A workout that was forgotten in one of them (the
 * last evening of a month) is written down on the way.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { addLogEntry, type WorkoutLogEntry } from "@/lib/workout";
import { closeForgotten } from "@/lib/workout-keep";
import { recordId } from "./record-id";
import { isWorkoutKey, readStoredWorkouts, readWorkoutLog, removeStoredWorkout, writeWorkoutLog } from "./workout-storage";

export interface PhoneWorkout {
  program: string;
  entry: WorkoutLogEntry;
}

const NONE: readonly PhoneWorkout[] = [];

/** `programs` must keep its identity while it means the same. Empty until the phone was read. */
export function usePhoneLogs(programs: readonly string[], onClosed: (program: string, entry: WorkoutLogEntry) => void): readonly PhoneWorkout[] {
  const [found, setFound] = useState(NONE);
  const onClosedRef = useRef(onClosed);
  useEffect(() => {
    onClosedRef.current = onClosed;
  }, [onClosed]);

  const read = useCallback(() => {
    const all: PhoneWorkout[] = [];
    const fresh: PhoneWorkout[] = [];
    for (const program of programs) {
      const { closed, gone } = closeForgotten(readStoredWorkouts(program), Date.now(), recordId);
      let log = readWorkoutLog(program);
      for (const entry of closed) {
        log = addLogEntry(log, entry);
        fresh.push({ program, entry });
      }
      if (closed.length) writeWorkoutLog(program, log);
      for (const dayNumber of gone) removeStoredWorkout(program, dayNumber);
      for (const entry of log) all.push({ program, entry });
    }
    setFound(all.length ? all : NONE);
    for (const { program, entry } of fresh) onClosedRef.current(program, entry);
  }, [programs]);

  useEffect(() => {
    if (!programs.length) return;
    // The phone's storage is the outside world.
    const first = window.setTimeout(read, 0);
    const onVisible = () => {
      if (document.visibilityState === "visible") read();
    };
    const onStorage = (event: StorageEvent) => {
      if (isWorkoutKey(event.key, programs)) read();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearTimeout(first);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onStorage);
    };
  }, [programs, read]);

  return found;
}
