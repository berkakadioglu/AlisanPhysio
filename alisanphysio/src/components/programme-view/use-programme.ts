"use client";

/**
 * What every program page shares (the client's home, a month's page, the
 * staff preview and the private link page): the open day in the address, the
 * workouts on this phone and what they say about each day.
 */
import { useEffect, useMemo } from "react";
import { pageTitle } from "@/lib/brand";
import type { ViewDay } from "@/lib/programme-view";
import { localDay } from "@/lib/week";
import { dayOfWorkout } from "@/lib/client-training";
import { countsIn, type CountedDay } from "@/lib/workout-days";
import { isStarted, type WorkoutLogEntry } from "@/lib/workout";
import { useNow } from "@/components/deck/use-now";
import type { AccountSide } from "@/components/workout/use-account-side";
import { useDayWorkouts } from "@/components/workout/use-day-workouts";
import type { DayState } from "./day-cards";
import { useOpenDay } from "./use-open-day";

export function useProgramme({
  title,
  days,
  allDays,
  workoutScope,
  preview,
  known,
  account,
  onRecord,
  asOf,
  onBehind,
}: {
  /** The page's own title: back on the days, the tab says it again. */
  title: string;
  /** The workouts: the daily routine is not one of them (lib/workout-days). */
  days: ViewDay[];
  /** All days of the program, the daily routine too: what was recorded for it counts nowhere. */
  allDays: readonly CountedDay[];
  /**
   * Where the workouts are kept on this device: the program id on the client's
   * pages, a hash of the link token on the link page, a place of its own for
   * the staff preview; null = there is no program.
   */
  workoutScope: string | null;
  /** The staff preview: nothing of it is written down. */
  preview?: boolean;
  /** The signed-in client's page: what the server has of this program, and where a new record goes. */
  known?: readonly WorkoutLogEntry[];
  account?: AccountSide | null;
  onRecord?: (entry: WorkoutLogEntry) => void;
  /** When the server read the program, and how this page gets a newer one. */
  asOf?: number;
  onBehind?: () => void;
}) {
  const { open, openDay, closeDay } = useOpenDay(days.length);
  const workouts = useDayWorkouts({ days, scope: workoutScope, preview, known, account, onRecord, asOf, onBehind });
  const now = useNow(true, 60_000);
  const today = localDay(now);

  /** Null until the phone was read. */
  const states = useMemo<DayState[] | null>(() => {
    if (!workouts.ready || !now) return null;
    const titles = days.map((day) => day.title);
    const isOurs = countsIn(allDays);
    const log = workouts.log.filter(isOurs);
    return days.map((_, i) => {
      // By title first: Alişan may have put another day in front.
      const last = log.find((entry) => dayOfWorkout(entry, titles) === i) ?? null;
      return {
        running: isStarted(workouts.sessionFor(i)),
        last: last && { day: localDay(last.finishedAt), seconds: last.seconds },
      };
    });
  }, [workouts, days, allDays, now]);

  // The running day, else the first one: its first video is made ready.
  const likely = Math.max(0, days.findIndex((_, i) => isStarted(workouts.sessionFor(i))));
  const warmId = days[likely]?.exercises[workouts.sessionFor(likely)?.at ?? 0]?.videoId ?? null;

  const openTitle = open === null ? null : days[open]?.title;
  useEffect(() => {
    document.title = openTitle ? pageTitle(openTitle) : title;
  }, [openTitle, title]);

  return { open, openDay, closeDay, workouts, states, today, warmId };
}
