import type { SupabaseClient } from "@supabase/supabase-js";
import { applyAdjustments, type Adjustment } from "@/lib/adjustments";
import { formatMonth, type Lang } from "@/lib/i18n";
import { programOfMonth, programsBefore, replacedOn, reviewProgram } from "@/lib/month-programs";
import { isReviewDue, localToday, programTimeZone, thisMonthISO } from "@/lib/month";
import { trainingDays, type ExerciseWithVideo } from "@/lib/program-detail";
import {
  buildChat,
  initialsOf,
  pickHome,
  type ChatItem,
  type CoachMessage,
  type ProgramSummary,
  type ReviewState,
} from "@/lib/program-home";
import { dayPicture, viewDaysFromTraining, type ViewDay } from "@/lib/programme-view";
import type { PainReport } from "@/lib/pain";
import { loadAdjustments, loadPainReports, loadRunning, loadWorkouts, type KnownWorkout } from "@/lib/records-data";
import type { ProgramDay, Role } from "@/lib/types";
import type { AccountWorkout } from "@/lib/workout-keep";

const EXERCISE_COLUMNS =
  "id, program_id, name, sets, reps, instructions, media_url, order_index, library_id, day_id, exercise_library(youtube_url)";

export interface ProgramPage {
  /** When the program was read: a workout can come from a page that knows a newer one. */
  loadedAt: number;
  /** The open program; null = nothing was written for this client yet. `until`: the day a newer one of its month took over. */
  program: { id: string; monthStart: string; until: string | null; days: ViewDay[] } | null;
  /** The month under Alişan's name. */
  monthStart: string;
  items: ChatItem[];
  isHome: boolean;
  /** "Which day today?"; other months say which month they are. */
  asksForToday: boolean;
  /** Today where the client lives, until the phone's own clock is read. */
  today: string;
  /** On the home only: the programs before this one, also an older one of the same month. */
  earlier: { id: string; monthStart: string; until: string | null; days: string[]; picture: string | null }[];
  /** The month "Back to ..." names, on every other month's page. */
  homeMonth: string | null;
  /** All of the client's programs: the week counts the workouts of each. */
  programIds: string[];
  /** What was recorded so far (migration 0025); `ready` is false while the database has no place for it. */
  records: { ready: boolean; workouts: KnownWorkout[]; pain: PainReport[] };
  /** The unfinished workouts on the account (migration 0027), of all programs. Never in the staff preview. */
  running: { ready: boolean; copies: AccountWorkout[] };
  client: { id: string; name: string; initials: string; firstName: string | null; since: string | null; staff: boolean };
}

export type ProgramRow = {
  id: string;
  title: string;
  month_start_date: string;
  notes: string | null;
  created_at: string;
  program_days: ProgramDay[];
  exercises: ExerciseWithVideo[];
};

/** The days the client sees: those without exercises are left out, so their numbers are too. */
export function daysOf(days: ProgramDay[], exercises: ExerciseWithVideo[], lang: Lang): ViewDay[] {
  return viewDaysFromTraining(trainingDays(days, exercises, lang), lang).filter((day) => day.exercises.length > 0);
}

/**
 * One client's program page: the home (`programId` null) or one month. Null
 * when that month is not this client's. The signed-in client passes their own
 * id, the staff preview the client's; every query names it, because staff can
 * read every row. `readOnly` (the preview) reads no messages and no unfinished
 * workouts: they are the client's own rows, and RLS keeps them so.
 */
export async function loadProgramPage(
  supabase: SupabaseClient,
  {
    clientId,
    programId,
    lang,
    base,
    readOnly,
    fallbackName,
    now = new Date(),
  }: {
    clientId: string;
    programId: string | null;
    lang: Lang;
    base: string;
    readOnly: boolean;
    fallbackName: string;
    now?: Date;
  },
): Promise<ProgramPage | null> {
  const [profile, programs, reviews, messages, workouts, pain, running] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, role, created_at, timezone")
      .eq("id", clientId)
      .maybeSingle<{ full_name: string | null; role: Role | null; created_at: string | null; timezone: string | null }>(),
    supabase
      .from("programs")
      .select(
        "id, title, month_start_date, notes, created_at, program_days(id, title, order_index), exercises(id, name, sets, reps, media_url, order_index, day_id, exercise_library(youtube_url))",
      )
      .eq("kind", "client")
      .eq("client_id", clientId)
      .order("month_start_date", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<ProgramRow[]>(),
    supabase
      .from("program_reviews")
      .select("program_id")
      .eq("client_id", clientId)
      .returns<{ program_id: string }[]>(),
    readOnly
      ? Promise.resolve({ data: null })
      : supabase
          .from("notifications")
          .select("id, title, body, read, created_at")
          .eq("user_id", clientId)
          .eq("type", "manual")
          .order("created_at", { ascending: false })
          .limit(50)
          .returns<{ id: string; title: string; body: string | null; read: boolean; created_at: string }[]>(),
    loadWorkouts(supabase, clientId),
    loadPainReports(supabase, clientId),
    readOnly ? { ready: false, copies: [] } : loadRunning(supabase, clientId),
  ]);
  if (programs.error) throw new Error("Could not load programs");
  if (reviews.error) throw new Error("Could not load program reviews");

  const rows = programs.data ?? [];
  const summaries: ProgramSummary[] = rows.map((row) => ({
    id: row.id,
    monthStart: row.month_start_date,
    title: row.title,
    notes: row.notes,
    createdAt: row.created_at,
    days: daysOf(row.program_days ?? [], row.exercises ?? [], lang).map((day) => ({ title: day.title, picture: dayPicture(day) })),
  }));

  const timeZone = programTimeZone(profile.data?.timezone);
  const thisMonth = thisMonthISO(now, timeZone);
  const pick = pickHome(summaries, thisMonth);
  const program = programId ? (summaries.find((p) => p.id === programId) ?? null) : pick.home;
  if (programId && !program) return null;
  const isHome = program?.id === pick.home?.id;

  let days: ViewDay[] = [];
  let adjustments: Adjustment[] = [];
  if (program) {
    // The coaching texts of the open month only.
    const [{ data, error }, active] = await Promise.all([
      supabase
        .from("exercises")
        .select(EXERCISE_COLUMNS)
        .eq("program_id", program.id)
        .order("order_index", { ascending: true })
        .returns<ExerciseWithVideo[]>(),
      loadAdjustments(supabase, program.id),
    ]);
    if (error) throw new Error("Could not load the program");
    adjustments = active;
    days = applyAdjustments(
      daysOf(rows.find((row) => row.id === program.id)?.program_days ?? [], data ?? [], lang),
      adjustments,
      lang,
    );
  }

  // One review per month: the month's program asks for it, and knows when an older one was reviewed already.
  const reviewedIds = new Set((reviews.data ?? []).map((r) => r.program_id));
  const isMonths = program !== null && programOfMonth(summaries, program.monthStart)?.id === program.id;
  const about = program && (isMonths && !reviewedIds.has(program.id) ? reviewProgram(summaries, program.monthStart, reviewedIds) : program);
  const due = isMonths && days.length > 0 && isReviewDue(program!.monthStart, now, timeZone);
  const review: ReviewState = about && reviewedIds.has(about.id) ? "sent" : due ? "due" : null;

  const coachMessages: CoachMessage[] = (messages.data ?? []).map((m) => ({
    id: m.id,
    title: m.title,
    body: m.body,
    read: m.read,
    createdAt: m.created_at,
  }));

  const fullName = profile.data?.full_name?.trim() || null;
  const name = fullName ?? fallbackName;
  const firstName = fullName?.split(/\s+/)[0] ?? null;
  const until = (p: ProgramSummary) => replacedOn(summaries, p, timeZone);
  // Some programs are older than the account they were written for.
  const since = [profile.data?.created_at?.slice(0, 7), summaries.at(-1)?.monthStart.slice(0, 7)].filter((m): m is string => !!m).sort()[0];
  return {
    loadedAt: now.getTime(),
    program: program && { id: program.id, monthStart: program.monthStart, until: until(program), days },
    monthStart: program?.monthStart ?? thisMonth,
    items: buildChat({
      lang,
      base,
      program,
      pick,
      before: program ? programsBefore(summaries, program) : [],
      messages: coachMessages,
      pain,
      adjustments,
      firstName,
      review,
      reviewed: about?.id,
      readOnly,
      now,
      timeZone,
    }),
    isHome,
    asksForToday: isHome && program !== null && program.monthStart <= thisMonth,
    today: localToday(now, timeZone),
    earlier: isHome
      ? pick.earlier.map((p) => ({
          id: p.id,
          monthStart: p.monthStart,
          until: until(p),
          days: p.days.map((d) => d.title),
          picture: p.days.find((d) => d.picture)?.picture ?? null,
        }))
      : [],
    homeMonth: isHome ? null : (pick.home?.monthStart ?? null),
    programIds: summaries.map((p) => p.id),
    records: { ready: workouts.ready, workouts: workouts.workouts, pain },
    running,
    client: {
      id: clientId,
      name,
      initials: initialsOf(name, lang),
      firstName,
      since: since ? formatMonth(`${since}-01`, lang) : null,
      staff: profile.data?.role === "admin" || profile.data?.role === "manager",
    },
  };
}
