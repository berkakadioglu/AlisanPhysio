import { formatMonth, setsEffort, t, type Lang } from "@/lib/i18n";
import type { Exercise, ProgramDay } from "@/lib/types";
import { dailyLast } from "@/lib/workout-days";

export type ExerciseWithVideo = Exercise & {
  exercise_library: { youtube_url: string | null } | null;
};
export type TrainingDay = { id: string; title: string; daily?: boolean; exercises: ExerciseWithVideo[] };

/** The days in their order, the daily routine after the workouts. */
export function trainingDays(days: ProgramDay[], exercises: ExerciseWithVideo[], lang: Lang): TrainingDay[] {
  const byOrder = (a: { order_index: number }, b: { order_index: number }) => a.order_index - b.order_index;
  const sections: TrainingDay[] = dailyLast([...days].sort(byOrder).map((day) => ({ ...day, daily: Boolean(day.is_daily) }))).map((day, index) => ({
    id: day.id,
    title: day.title?.trim() || (day.daily ? t(lang, "daily.title") : t(lang, "prog.day", { n: index + 1 })),
    ...(day.daily && { daily: true }),
    exercises: exercises.filter((exercise) => exercise.day_id === day.id).sort(byOrder),
  }));
  const orphans = exercises.filter((exercise) => !days.some((day) => day.id === exercise.day_id)).sort(byOrder);
  const workouts = sections.filter((day) => !day.daily).length;
  if (orphans.length) sections.push({ id: "ungrouped", title: t(lang, "prog.day", { n: workouts + 1 }), exercises: orphans });
  return dailyLast(sections);
}

export function exerciseEffort(exercise: Pick<Exercise, "sets" | "reps">, lang: Lang): string | null {
  const reps = exercise.reps?.trim();
  if (exercise.sets != null && reps) return `${exercise.sets} × ${reps}`;
  if (exercise.sets != null) return setsEffort(lang, exercise.sets);
  return reps || null;
}

/** Month-only titles may have been authored in either supported language. */
export function titleIsMonth(title: string, month: string): boolean {
  const normalize = (value: string, lang: Lang) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase(lang);
  return (["en", "tr"] as const).some((lang) => normalize(title, lang) === normalize(formatMonth(month, lang), lang));
}
