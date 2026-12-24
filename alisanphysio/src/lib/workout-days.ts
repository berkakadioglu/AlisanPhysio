/**
 * Which days of a program are workouts. The daily routine (program_days.is_daily,
 * migration 0028) is a day like the others in the database, but it is done every
 * day, next to the workouts, and never counts as one: no number, no "Last done",
 * no place in a week, a month or a total. Every place that lists or counts days or
 * recorded workouts asks here. Pure.
 */
import { dayOfWorkout, type TrainedWorkout } from "@/lib/client-training";

export interface Markable {
  /** The daily routine. Missing = an ordinary day, also in a database from before 0028. */
  daily?: boolean;
}

/** The daily routine stands after the workouts, wherever it was written: their numbers go through. */
export function dailyLast<D extends Markable>(days: readonly D[]): D[] {
  return [...days.filter((day) => !day.daily), ...days.filter((day) => day.daily)];
}

export const workoutDays = <D extends Markable>(days: readonly D[]): D[] => days.filter((day) => !day.daily);

/** At most one: the database sees to that. */
export const dailyDay = <D extends Markable>(days: readonly D[]): D | null => days.find((day) => day.daily) ?? null;

/** A day as far as counting needs it. */
export interface CountedDay extends Markable {
  title: string;
}

/** The days of each program, all of them, in the order the client sees them. */
export type DaysByProgram = Readonly<Record<string, readonly CountedDay[]>>;

/**
 * Whether a recorded workout counts. One that was recorded for a day that is the
 * daily routine now is kept, but it is not a workout. One of a program that is
 * gone, or not known here, stays what it was.
 */
export function counts(workout: Pick<TrainedWorkout, "program" | "dayNumber" | "dayTitle">, days: DaysByProgram): boolean {
  const own = workout.program === null ? undefined : days[workout.program];
  if (!own?.some((day) => day.daily)) return true;
  const at = dayOfWorkout(workout, own.map((day) => day.title));
  return at === null || !own[at].daily;
}

export const countedWorkouts = <W extends Pick<TrainedWorkout, "program" | "dayNumber" | "dayTitle">>(workouts: readonly W[], days: DaysByProgram): W[] =>
  workouts.filter((workout) => counts(workout, days));

/** The same for the records of one program. */
export const countsIn =
  (days: readonly CountedDay[]) =>
  (workout: Pick<TrainedWorkout, "dayNumber" | "dayTitle">): boolean =>
    counts({ ...workout, program: "this" }, { this: days });
