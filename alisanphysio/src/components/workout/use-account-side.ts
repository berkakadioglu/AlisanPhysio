"use client";

/**
 * What the account keeps of the open program's unfinished workouts, for the
 * signed-in client's own pages (null everywhere else, and before migration
 * 0027). Sending itself is the outbox's; this is what a workout needs of it.
 */
import { useEffect, useMemo } from "react";
import type { WorkoutSession } from "@/lib/workout";
import type { AccountWorkout, KnownVersions, StoredWorkout } from "@/lib/workout-keep";
import { accountCopies, discardCopy, dropCopy, holdFor, isOver, knowCopy, sendCopy, sendCopyIfNew, unsentCopies } from "./outbox";
import { readStoredWorkouts } from "./workout-storage";

/** While a workout runs: also what alone would wait for the next tick (another exercise on the screen). */
const EVERY_MS = 60_000;

export interface AccountSide {
  copies: () => AccountWorkout[];
  isOver: (id: string) => boolean;
  unsent: () => ReadonlyMap<string, KnownVersions>;
  /** The phone has met this version. */
  know: (copy: AccountWorkout) => void;
  /** The workout as the phone keeps it now: something was done. */
  send: (workout: StoredWorkout) => void;
  /** The same after reading the phone: only what nobody has sent yet. */
  sendIfNew: (workout: StoredWorkout) => void;
  /** Nothing of it is left to keep. */
  drop: (session: Pick<WorkoutSession, "id" | "changedAt">, dayNumber: number) => void;
  /** Deleted by the client: `emptied` is its last state, for every phone that still has it. */
  discard: (session: Pick<WorkoutSession, "id" | "changedAt">, emptied: StoredWorkout) => void;
}

export function useAccountSide({
  client,
  program,
  loaded,
  news,
}: {
  client: string | null;
  program: string | null;
  /** What came with the page, of this program; null when nothing of it goes to the account. */
  loaded: readonly AccountWorkout[] | null;
  /** The outbox's: with something new the phone and the account meet again. */
  news: number;
}): AccountSide | null {
  const side = useMemo<AccountSide | null>(() => {
    void news;
    if (!client || !program || !loaded) return null;
    return {
      copies: () => accountCopies(client, loaded).filter((copy) => copy.program === program),
      isOver,
      unsent: () => unsentCopies(client),
      know: (copy) => knowCopy(client, copy),
      send: (workout) => sendCopy(client, program, workout),
      sendIfNew: (workout) => sendCopyIfNew(client, program, workout),
      drop: ({ id, changedAt }, dayNumber) => {
        if (id && changedAt !== null) dropCopy(client, program, { id, dayNumber, changedAt });
      },
      discard: ({ id, changedAt }, emptied) => {
        if (id && changedAt !== null) discardCopy(client, program, { id, changedAt }, emptied);
      },
    };
  }, [client, program, loaded, news]);

  useEffect(() => {
    if (!side || !program) return;
    const read = () => readStoredWorkouts(program);
    const release = holdFor(program, read);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") for (const workout of read()) side.send(workout);
    }, EVERY_MS);
    return () => {
      release();
      window.clearInterval(id);
    };
  }, [side, program]);

  return side;
}
