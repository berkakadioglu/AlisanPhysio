/**
 * What a client's recorded workouts add up to: a month, its days, and what is
 * often left out. For Alişan's client page and the client's own Progress.
 * Pure; days are the client's own calendar days. Never a score or a streak.
 */
import { exerciseKey, normalizedExerciseName, sameExercise } from "@/lib/exercise-key";
import type { RecordedExercise } from "@/lib/workout";

export interface TrainedWorkout {
  /** Null for one from before the deck, on the phone only. */
  id: string | null;
  /** Null when the program was deleted. */
  program: string | null;
  dayNumber: number;
  dayTitle: string;
  /** "2026-12-10" */
  day: string;
  seconds: number;
  /** Exercises done. */
  done: number;
  finishedAt: number;
  exercises: RecordedExercise[] | null;
}

export interface Totals {
  workouts: number;
  exercises: number;
  seconds: number;
}

/** The workouts of a stretch of days, both ends included. */
export function totals(workouts: readonly TrainedWorkout[], from: string, to: string): Totals {
  const sum: Totals = { workouts: 0, exercises: 0, seconds: 0 };
  for (const w of workouts) {
    if (w.day < from || w.day > to) continue;
    sum.workouts++;
    sum.exercises += w.done;
    sum.seconds += w.seconds;
  }
  return sum;
}

/**
 * Which of today's days a workout was: the one with the same title, because a
 * day can move; without one (it was renamed) the one with the same number.
 */
export function dayOfWorkout(workout: Pick<TrainedWorkout, "dayNumber" | "dayTitle">, titles: readonly string[]): number | null {
  const names = titles.map(normalizedExerciseName);
  const name = normalizedExerciseName(workout.dayTitle);
  const at = workout.dayNumber - 1;
  if (names[at] === name) return at;
  const moved = names.indexOf(name);
  if (moved >= 0) return moved;
  return at < titles.length ? at : null;
}

/** How often each day of a program was done, and when last. */
export function perDay(workouts: readonly TrainedWorkout[], program: string, titles: readonly string[]): { times: number; last: string | null }[] {
  const days = titles.map(() => ({ times: 0, last: null as string | null }));
  for (const w of workouts) {
    const at = w.program === program ? dayOfWorkout(w, titles) : null;
    if (at === null) continue;
    const day = days[at];
    day.times++;
    if (!day.last || w.day > day.last) day.last = w.day;
  }
  return days;
}

const LOOK_BACK = 4;
const OFTEN = 3;

export interface LeftOut<E> {
  exercise: E;
  /** Left out `n` of the last `of` times. */
  n: number;
  of: number;
}

/**
 * Exercises not touched in 3 of the last 4 recorded workouts of their day. One
 * that Alişan had skipped, or that was not in the day yet, says nothing; an
 * optional one may be left out.
 */
export function oftenLeftOut<E extends { name: string; libraryId: string | null; optional: boolean }>(
  workouts: readonly TrainedWorkout[],
  program: string,
  days: readonly { title: string; exercises: readonly E[] }[],
): LeftOut<E>[] {
  const titles = days.map((d) => d.title);
  const mine = workouts.filter((w) => w.program === program && w.exercises).sort((a, b) => b.finishedAt - a.finishedAt);
  const out = new Map<string, LeftOut<E>>();
  days.forEach((day, i) => {
    const last = mine.filter((w) => dayOfWorkout(w, titles) === i).slice(0, LOOK_BACK);
    for (const exercise of day.exercises) {
      if (exercise.optional) continue;
      const states = last.flatMap((w) => w.exercises!.find((r) => sameExercise(r, exercise))?.state ?? []).filter((s) => s !== "off");
      const n = states.filter((s) => s === "none" || s === "skipped").length;
      const key = exerciseKey(exercise.libraryId, exercise.name);
      if (n >= OFTEN && n > (out.get(key)?.n ?? 0)) out.set(key, { exercise, n, of: states.length });
    }
  });
  return [...out.values()].sort((a, b) => b.n / b.of - a.n / a.of);
}
