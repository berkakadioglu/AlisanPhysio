/** Everything the Progress page shows, for the signed-in client and for the staff preview. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { daysByProgram, loadClientPrograms, type ProgramOnPage } from "@/lib/client-page-data";
import type { Lang } from "@/lib/i18n";
import { localToday } from "@/lib/month";
import { programInUse } from "@/lib/month-programs";
import { loadTraining, type TrainingRecords } from "@/lib/records-data";
import type { Measurement, Role } from "@/lib/types";
import { countedWorkouts, type DaysByProgram } from "@/lib/workout-days";

export interface ProgressPageData {
  training: TrainingRecords;
  /** The program in use and all others: the phone keeps its workouts by program. */
  program: ProgramOnPage | null;
  programIds: string[];
  /** Which of their days are workouts, for what only the phone knows. */
  days: DaysByProgram;
  /** Newest first. */
  measurements: Measurement[];
  heightCm: number | null;
  /** Staff's own training is not recorded. */
  staff: boolean;
  /** Where the client lives, until the phone's own clock is read. */
  today: string;
}

/** Every query names the client: staff can read all rows. */
export async function loadProgress(supabase: SupabaseClient, clientId: string, lang: Lang): Promise<ProgressPageData> {
  const [{ data: profile }, measurements, programs, training] = await Promise.all([
    supabase
      .from("profiles")
      .select("height_cm, timezone, role")
      .eq("id", clientId)
      .maybeSingle<{ height_cm: number | null; timezone: string | null; role: Role | null }>(),
    supabase
      .from("measurements")
      .select("id, client_id, measured_on, weight_kg, waist_cm, hip_cm, arm_cm, chest_cm, created_at")
      .eq("client_id", clientId)
      .order("measured_on", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<Measurement[]>(),
    loadClientPrograms(supabase, clientId, lang),
    loadTraining(supabase, clientId),
  ]);
  if (measurements.error) throw new Error("Could not load the measurements");
  const today = localToday(new Date(), profile?.timezone);
  const days = daysByProgram(programs);
  return {
    // The daily routine counts nowhere here, also not what was once recorded for it.
    training: { ...training, workouts: countedWorkouts(training.workouts, days) },
    program: programInUse(programs, today),
    programIds: programs.map((p) => p.id),
    days,
    measurements: measurements.data,
    heightCm: profile?.height_cm ?? null,
    staff: profile?.role === "admin" || profile?.role === "manager",
    today,
  };
}
