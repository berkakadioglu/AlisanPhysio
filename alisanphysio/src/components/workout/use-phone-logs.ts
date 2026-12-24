"use client";

/**
 * The finished workouts of programs that are not open, from this phone: the
 * week counts every program. A workout that was forgotten in one of them (the
 * last evening of a month), here or on another phone, is written down on the
 * way; one that is still going waits where it is.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { addLogEntry, type WorkoutLogEntry } from "@/lib/workout";
import { closeForgotten, meet, readKept, type AccountWorkout, type KnownVersions, type StoredWorkout } from "@/lib/workout-keep";
import { recordId } from "./record-id";
import { isWorkoutKey, readStoredWorkouts, readWorkoutLog, removeStoredWorkout, writeWorkoutLog } from "./workout-storage";

export interface PhoneWorkout {
  program: string;
  entry: WorkoutLogEntry;
}

const NONE: readonly PhoneWorkout[] = [];

/** The account's copies, for programs that are not open (use-account-side does it for the open one). */
export interface OtherCopies {
  copies: () => AccountWorkout[];
  unsent: () => ReadonlyMap<string, KnownVersions>;
  /** The finished workouts the server knows. */
  finished: ReadonlySet<string>;
  /** Forgotten with nothing ticked: nothing to write down. */
  drop: (copy: AccountWorkout) => void;
}

/** `programs` and `account` must keep their identity while they mean the same. Empty until the phone was read. */
export function usePhoneLogs(
  programs: readonly string[],
  onClosed: (program: string, entry: WorkoutLogEntry) => void,
  account: OtherCopies | null = null,
): readonly PhoneWorkout[] {
  const [found, setFound] = useState(NONE);
  const onClosedRef = useRef(onClosed);
  useEffect(() => {
    onClosedRef.current = onClosed;
  }, [onClosed]);

  const read = useCallback(() => {
    const all: PhoneWorkout[] = [];
    const fresh: PhoneWorkout[] = [];
    const now = Date.now();
    const copies = account?.copies() ?? [];
    for (const program of programs) {
      let log = readWorkoutLog(program);
      const phone = readStoredWorkouts(program);
      const theirs = copies.filter((copy) => copy.program === program);
      const finished = new Set([...(account?.finished ?? []), ...log.map((entry) => entry.id ?? "")]);
      const { workouts: met, absorbed } = account ? meet(phone, theirs, { days: [], finished, unsent: account.unsent(), now }) : { workouts: phone, absorbed: [] };
      for (const copy of theirs) if (absorbed.some(({ id }) => id === copy.id)) account?.drop(copy);
      const nameOf = ({ raw }: StoredWorkout) => readKept(raw)?.session.id ?? raw;
      /** What is still going stays on the phone as it is until its program is opened. */
      const going = new Set<string>();
      let wrote = false;
      for (const one of met) {
        const { closed, gone } = closeForgotten([one], now, recordId);
        if (!gone.length) going.add(nameOf(one));
        for (const entry of closed) {
          log = addLogEntry(log, entry);
          fresh.push({ program, entry });
          wrote = true;
        }
        const copy = theirs.find(({ raw }) => raw === one.raw);
        if (gone.length && !closed.length && copy) account?.drop(copy);
      }
      if (wrote) writeWorkoutLog(program, log);
      for (const one of phone) if (!going.has(nameOf(one))) removeStoredWorkout(program, one.dayNumber);
      for (const entry of log) all.push({ program, entry });
    }
    setFound(all.length ? all : NONE);
    for (const { program, entry } of fresh) onClosedRef.current(program, entry);
  }, [programs, account]);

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
