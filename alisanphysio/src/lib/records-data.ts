/**
 * Reading the training records of migration 0025. A database without it has
 * none ("ready" is false), and a failed read only leaves the records out: the
 * program is what the page is for. Staff can read every row, so every query
 * names the client or the program itself.
 */
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseAdjustments, type Adjustment } from "@/lib/adjustments";
import { checkOfRow, DAILY_COLUMNS, type DailyCheck, type DailyRow } from "@/lib/daily";
import { PAIN_COLUMNS, painReport, type PainReport, type PainRow } from "@/lib/pain";
import { accountWorkout, isMissing, RUNNING_COLUMNS, type DbError, type RunningRow } from "@/lib/records";
import type { AccountWorkout } from "@/lib/workout-keep";
import type { TrainedWorkout } from "@/lib/client-training";
import { asExercises, type WorkoutLogEntry } from "@/lib/workout";

/** A workout as the server has it: enough for "Last done" and the week. */
export interface KnownWorkout {
  /** Null when Alişan deleted the program. */
  program: string | null;
  entry: WorkoutLogEntry;
}

/** So many go to the page. */
const WORKOUTS_MAX = 200;
/** And so many are looked at to count them. */
const COUNTED_MAX = 1000;
const RUNNING_MAX = 30;
const REPORTS_MAX = 60;

function noted(what: string, error: DbError | null): boolean {
  if (!error) return true;
  if (isMissing(error)) return false;
  console.error(`[records] ${what} could not be read`, error.code);
  return true;
}

export const loadWorkouts = cache(async (
  supabase: SupabaseClient,
  clientId: string,
): Promise<{ ready: boolean; workouts: KnownWorkout[]; days: Pick<TrainedWorkout, "program" | "dayNumber" | "dayTitle">[] }> => {
  const { data, error } = await supabase
    .from("workouts")
    .select("id, program_id, day_number, day_title, started_at, finished_at, seconds, exercises_done, exercises_total")
    .eq("client_id", clientId)
    .order("finished_at", { ascending: false })
    .limit(COUNTED_MAX)
    .returns<
      {
        id: string;
        program_id: string | null;
        day_number: number;
        day_title: string;
        started_at: string;
        finished_at: string;
        seconds: number;
        exercises_done: number;
        exercises_total: number;
      }[]
    >();
  return {
    ready: noted("workouts", error),
    days: (data ?? []).map((row) => ({ program: row.program_id, dayNumber: row.day_number, dayTitle: row.day_title })),
    workouts: (data ?? []).slice(0, WORKOUTS_MAX).map((row) => ({
      program: row.program_id,
      entry: {
        id: row.id,
        dayNumber: row.day_number,
        dayTitle: row.day_title,
        startedAt: Date.parse(row.started_at),
        finishedAt: Date.parse(row.finished_at),
        seconds: row.seconds,
        done: row.exercises_done,
        total: row.exercises_total,
        leftOut: [],
        exercises: null,
      },
    })),
  };
});

/**
 * The unfinished workouts on the account, for the signed-in client's own pages
 * only (RLS gives them to nobody else). `ready` is false before migration 0027.
 */
export async function loadRunning(supabase: SupabaseClient, clientId: string): Promise<{ ready: boolean; copies: AccountWorkout[] }> {
  const { data, error } = await supabase
    .from("running_workouts")
    .select(RUNNING_COLUMNS)
    .eq("client_id", clientId)
    .order("changed_at", { ascending: false })
    .limit(RUNNING_MAX)
    .returns<RunningRow[]>();
  return { ready: noted("unfinished workouts", error), copies: (data ?? []).map(accountWorkout) };
}

export interface TrainingRecords {
  /** False: the database has no place for them yet. */
  ready: boolean;
  /** Newest first, without what was done in them. */
  workouts: TrainedWorkout[];
  /** The days a program was opened. */
  opens: string[];
}

type TrainedRow = {
  id: string;
  program_id: string | null;
  day_number: number;
  day_title: string;
  local_date: string;
  finished_at: string;
  seconds: number;
  exercises_done: number;
  exercises?: unknown;
};
const TRAINED = "id, program_id, day_number, day_title, local_date, finished_at, seconds, exercises_done";
const trained = (row: TrainedRow): TrainedWorkout => ({
  id: row.id,
  program: row.program_id,
  dayNumber: row.day_number,
  dayTitle: row.day_title,
  day: row.local_date,
  seconds: row.seconds,
  done: row.exercises_done,
  finishedAt: Date.parse(row.finished_at),
  exercises: asExercises(row.exercises),
});

/** What the months of a client add up from. */
export async function loadTraining(supabase: SupabaseClient, clientId: string): Promise<TrainingRecords> {
  const [workouts, opens] = await Promise.all([
    supabase.from("workouts").select(TRAINED).eq("client_id", clientId).order("finished_at", { ascending: false }).limit(1000).returns<TrainedRow[]>(),
    supabase
      .from("program_opens")
      .select("local_date")
      .eq("client_id", clientId)
      .order("local_date", { ascending: false })
      .limit(1000)
      .returns<{ local_date: string }[]>(),
  ]);
  noted("opened programs", opens.error);
  return {
    ready: noted("workouts", workouts.error),
    workouts: (workouts.data ?? []).map(trained),
    opens: [...new Set((opens.data ?? []).map((o) => o.local_date))],
  };
}

/** The ticks of the daily routine since a day of the client's calendar, newest first; none before migration 0028. */
export async function loadDailyChecks(supabase: SupabaseClient, clientId: string, from: string): Promise<DailyCheck[]> {
  const { data, error } = await supabase
    .from("daily_checks")
    .select(DAILY_COLUMNS)
    .eq("client_id", clientId)
    .gte("local_date", from)
    .order("local_date", { ascending: false })
    .limit(400)
    .returns<DailyRow[]>();
  noted("the daily routine", error);
  return (data ?? []).map(checkOfRow).filter((check): check is DailyCheck => check !== null);
}

/** The newest workouts of one program with what was done in them. */
export async function loadProgramWorkouts(supabase: SupabaseClient, programId: string): Promise<TrainedWorkout[]> {
  const { data, error } = await supabase
    .from("workouts")
    .select(`${TRAINED}, exercises`)
    .eq("program_id", programId)
    .order("finished_at", { ascending: false })
    .limit(40)
    .returns<TrainedRow[]>();
  noted("workouts", error);
  return (data ?? []).map(trained);
}

/**
 * Whose workouts may leave a phone when the client signs out there: all their
 * programs, once the server has a place for the workouts. Until then, none.
 */
export async function programsToForget(supabase: SupabaseClient, clientId: string): Promise<string[]> {
  const [{ error }, { data }] = await Promise.all([
    supabase.from("workouts").select("id").eq("client_id", clientId).limit(1),
    supabase.from("programs").select("id").eq("client_id", clientId).returns<{ id: string }[]>(),
  ]);
  return error ? [] : (data ?? []).map((program) => program.id);
}

export async function loadPainReports(supabase: SupabaseClient, clientId: string): Promise<PainReport[]> {
  const { data, error } = await supabase
    .from("pain_reports")
    .select(PAIN_COLUMNS)
    .eq("client_id", clientId)
    .order("reported_at", { ascending: false })
    .limit(REPORTS_MAX)
    .returns<PainRow[]>();
  noted("pain reports", error);
  return (data ?? []).map(painReport);
}

/** What is skipped or changed in one program right now, oldest first. */
export async function loadAdjustments(supabase: SupabaseClient, programId: string): Promise<Adjustment[]> {
  const { data, error } = await supabase
    .from("program_adjustments")
    .select("id, exercise_key, exercise_name, kind, replacement, message, created_at")
    .eq("program_id", programId)
    .is("taken_back_at", null)
    .order("created_at", { ascending: true });
  noted("adjustments", error);
  return parseAdjustments(data);
}
