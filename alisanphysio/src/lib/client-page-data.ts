/**
 * The programs of one client with their days, for Alişan's client page and the
 * client's own Progress, and what is often left out. Every query names the
 * client or the program, because staff can read every row.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Adjustment } from "@/lib/adjustments";
import { oftenLeftOut } from "@/lib/client-training";
import { withoutOptional } from "@/lib/coaching-blocks";
import { exerciseKey } from "@/lib/exercise-key";
import type { Lang } from "@/lib/i18n";
import { adjustmentOf } from "@/lib/pain-desk";
import type { ExerciseWithVideo } from "@/lib/program-detail";
import { dayPicture } from "@/lib/programme-view";
import { loadAdjustments, loadProgramWorkouts } from "@/lib/records-data";
import { firstPicture, programDays } from "@/lib/shelf-data";
import type { ProgramDay } from "@/lib/types";
import { countedWorkouts, workoutDays, type DaysByProgram } from "@/lib/workout-days";

export interface ProgramOnPage {
  id: string;
  title: string;
  /** "2026-12-01" */
  monthStart: string;
  createdAt: string;
  picture: string | null;
  /** The days with exercises, as the client sees them; the daily routine is the last. */
  days: { title: string; picture: string | null; daily?: boolean; exercises: number }[];
}

/** All programs of one person, oldest first; two of one month in the order they were written. */
export async function loadClientPrograms(supabase: SupabaseClient, clientId: string, lang: Lang): Promise<ProgramOnPage[]> {
  const { data, error } = await supabase
    .from("programs")
    .select(
      "id, title, month_start_date, created_at, program_days(*), exercises(id, name, sets, reps, media_url, library_id, order_index, day_id, exercise_library(youtube_url))",
    )
    .eq("kind", "client")
    .eq("client_id", clientId)
    .order("month_start_date", { ascending: true })
    .order("created_at", { ascending: true })
    .returns<{ id: string; title: string; month_start_date: string; created_at: string; program_days: ProgramDay[]; exercises: ExerciseWithVideo[] }[]>();
  if (error) throw new Error("Could not load the programs");
  return data.map((row) => {
    const days = programDays(row.program_days ?? [], row.exercises ?? [], lang);
    return {
      id: row.id,
      title: row.title,
      monthStart: row.month_start_date,
      createdAt: row.created_at,
      picture: firstPicture(days),
      days: days.map((day) => ({ title: day.title, picture: dayPicture(day), exercises: day.exercises.length, ...(day.daily && { daily: true }) })),
    };
  });
}

/** What the counting needs to know of these programs (lib/workout-days). */
export const daysByProgram = (programs: readonly Pick<ProgramOnPage, "id" | "days">[]): DaysByProgram =>
  Object.fromEntries(programs.map((p) => [p.id, p.days.map(({ title, daily }) => ({ title, ...(daily && { daily }) }))]));

export interface LeftOutRow {
  key: string;
  name: string;
  picture: string | null;
  n: number;
  of: number;
  /** Alişan skipped or changed it already. */
  adjustment: Adjustment | null;
}

/** "Often left out" in one program, with what Alişan did about it. */
export async function loadLeftOut(supabase: SupabaseClient, programId: string, lang: Lang): Promise<LeftOutRow[]> {
  const workouts = await loadProgramWorkouts(supabase, programId);
  if (workouts.length === 0) return [];
  const [{ data }, active] = await Promise.all([
    supabase
      .from("programs")
      .select(
        "program_days(*), exercises(id, name, sets, reps, instructions, media_url, library_id, order_index, day_id, exercise_library(youtube_url))",
      )
      .eq("id", programId)
      .maybeSingle<{ program_days: ProgramDay[]; exercises: ExerciseWithVideo[] }>(),
    loadAdjustments(supabase, programId),
  ]);
  // The daily routine is not a workout: nothing in it is "often left out".
  const all = programDays(data?.program_days ?? [], data?.exercises ?? [], lang);
  const counted = countedWorkouts(workouts, { [programId]: all });
  const days = workoutDays(all).map((day) => ({
    title: day.title,
    exercises: day.exercises.map((e) => ({
      name: e.name,
      libraryId: e.libraryId,
      picture: e.vertical ? null : e.videoId,
      optional: withoutOptional(e.instructions).optional,
    })),
  }));
  return oftenLeftOut(counted, programId, days).map(({ exercise, n, of }) => {
    const key = exerciseKey(exercise.libraryId, exercise.name);
    return { key, name: exercise.name, picture: exercise.picture, n, of, adjustment: adjustmentOf({ key, name: exercise.name }, active) };
  });
}
