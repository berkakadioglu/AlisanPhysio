/**
 * What the Progress page says about showing up: the week in words, the month,
 * each day of the program. Pure; days are the client's own calendar days.
 * Never a streak, a percentage or a score, and never a word of blame.
 */
import { totals, type TrainedWorkout } from "@/lib/client-training";
import { exercisesCount, t, type Lang } from "@/lib/i18n";
import { addDays, daysBetween, durationText, localDay, trainingWeek, weekdayName, type WeekDot } from "@/lib/week";
import type { WorkoutLogEntry } from "@/lib/workout";

/** The server's workouts and those that only this phone knows yet, newest first. */
export function withPhone(server: readonly TrainedWorkout[], phone: readonly { program: string; entry: WorkoutLogEntry }[]): TrainedWorkout[] {
  const known = new Set(server.map((w) => w.id));
  const mine = phone
    .filter(({ entry }) => entry.id === null || !known.has(entry.id))
    .map(({ program, entry }): TrainedWorkout => ({
      id: entry.id,
      program,
      dayNumber: entry.dayNumber,
      dayTitle: entry.dayTitle,
      day: localDay(entry.finishedAt),
      seconds: entry.seconds ?? 0,
      done: entry.done,
      finishedAt: entry.finishedAt,
      exercises: entry.exercises,
    }));
  return [...server, ...mine].sort((a, b) => b.finishedAt - a.finishedAt);
}

/** "32 exercises, 1 h 38 min": a time nobody measured is left out. */
export const amountText = (lang: Lang, exercises: number, seconds: number): string =>
  [exercisesCount(lang, exercises), seconds > 0 ? durationText(lang, seconds) : null].filter(Boolean).join(", ");

/** "once", "twice", "three times" … then "11 times". */
export const timesText = (lang: Lang, n: number): string => t(lang, n <= 10 ? `times.${n}` : "times.n", { n });

/** On how many days of a month ("2026-12-01") the client trained, twice on one day being one day. For the monthly review. */
export const daysTrained = (workouts: readonly TrainedWorkout[], month: string): number =>
  new Set(workouts.filter((w) => w.day.slice(0, 7) === month.slice(0, 7)).map((w) => w.day)).size;

export interface WeekStory {
  title: string;
  line: string;
  dots: WeekDot[];
  /** Nothing yet this week: the way to the program stands under it. */
  quiet: boolean;
}

/** Null before the first workout: there is nothing to tell yet. */
export function weekStory(lang: Lang, workouts: readonly TrainedWorkout[], today: string): WeekStory | null {
  // One finished after midnight elsewhere in the world is not from the future.
  const past = workouts.filter((w) => w.day <= today);
  const last = past.reduce<TrainedWorkout | null>((a, b) => (a && a.finishedAt >= b.finishedAt ? a : b), null);
  if (!last) return null;
  const { dots } = trainingWeek(lang, past.map((w) => w.day), today);
  const week = totals(past, dots[0].day, today);
  if (week.workouts === 0) {
    const ago = daysBetween(last.day, today);
    return {
      title: t(lang, "progress.quiet"),
      line: t(lang, ago === 1 ? "progress.lastYesterday" : "progress.lastDays", { day: last.dayTitle, n: ago }),
      dots,
      quiet: true,
    };
  }
  const before = totals(past, addDays(dots[0].day, -7), addDays(dots[0].day, -1)).workouts;
  const more = before > 0 ? week.workouts - before : 0;
  return {
    title: t(lang, "progress.trained", { times: timesText(lang, week.workouts) }),
    line: [`${amountText(lang, week.exercises, week.seconds)}.`, more > 0 ? t(lang, more === 1 ? "progress.oneMore" : "progress.more", { n: more }) : null]
      .filter(Boolean)
      .join(" "),
    dots,
    quiet: false,
  };
}

/** The months that can be looked at: from the first workout to this one, oldest first. */
export function monthsWith(workouts: readonly TrainedWorkout[], today: string): string[] {
  const current = `${today.slice(0, 7)}-01`;
  const months = new Set(workouts.filter((w) => w.day <= today).map((w) => `${w.day.slice(0, 7)}-01`));
  return [...months.add(current)].sort();
}

/** "3 times, last on Thursday 17", "Once, today", "Not yet this month". */
export function dayLine(lang: Lang, { times, last }: { times: number; last: string | null }, today: string): string {
  if (times === 0 || !last) return t(lang, "client.notYet");
  const when =
    last === today
      ? t(lang, "progress.today")
      : t(lang, "progress.onDay", { weekday: weekdayName(lang, last), n: Number(last.slice(8)) });
  return times === 1 ? t(lang, "progress.dayOnce", { when }) : t(lang, "progress.dayTimes", { n: times, when });
}
