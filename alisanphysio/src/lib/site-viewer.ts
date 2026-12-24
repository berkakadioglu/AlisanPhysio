/**
 * Who looks at a public page: a visitor, a client or staff. A client's own
 * rows are read with their session, and every query names them. Nothing of it
 * is ever cached: these pages are made for every request.
 */
import { cache } from "react";
import type { Lang } from "@/lib/i18n";
import { localToday } from "@/lib/month";
import { programToOpen, type MonthProgram } from "@/lib/month-programs";
import { daysOf, type ProgramRow } from "@/lib/program-home-data";
import { initialsOf } from "@/lib/program-home";
import { loadRunning } from "@/lib/records-data";
import { countToWrite } from "@/lib/shelf-data";
import type { StaffWaiting } from "@/lib/site-staff";
import { programWords, runningFrom, runningNow, type SiteProgram, type SiteProgramWords } from "@/lib/site-program";
import { newPainReports, upcomingCalls } from "@/lib/staff-counts";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { counts, type CountedDay } from "@/lib/workout-days";

export type SiteViewer =
  | { kind: "visitor" }
  | {
      kind: "staff";
      initials: string;
      firstName: string | null;
      /** What waits for them; null when it could not be counted. */
      waiting: StaffWaiting | null;
      /** They have a program of their own to train with. */
      ownProgram: boolean;
    }
  | {
      kind: "client";
      id: string;
      initials: string;
      /** Their program and what the page says about it; null while nothing is written for them. */
      own: { lang: Lang; client: string; program: SiteProgram; words: SiteProgramWords } | null;
      /** The programs whose workouts leave this phone when they sign out (see programsToForget). */
      forget: readonly string[];
    };

/** Read for staff only, with their own session; the page is a public one all the same when it can't be. */
async function loadStaff(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, timeZone: string | null): Promise<{ waiting: StaffWaiting | null; ownProgram: boolean }> {
  const [toWrite, pain, calls, own] = await Promise.all([
    countToWrite(supabase, timeZone).catch(() => null),
    newPainReports(supabase),
    upcomingCalls(supabase),
    supabase.from("programs").select("id").eq("kind", "client").eq("client_id", userId).limit(1),
  ]);
  if (!toWrite) console.error("[site] what waits for staff could not be counted");
  return { waiting: toWrite && { month: toWrite.month, toWrite: toWrite.count, pain, calls }, ownProgram: (own.data?.length ?? 0) > 0 };
}

type Listed = MonthProgram & { days: CountedDay[] };

/** So many of the newest workouts are looked at to find the last one that counts. */
const LAST_OF = 40;

/** One lookup per request: the header and the home page ask for the same. */
export const getSiteViewer = cache(async (lang: Lang): Promise<SiteViewer> => {
  const viewer = await getViewer();
  if (!viewer) return { kind: "visitor" };
  const { userId } = viewer;
  const now = Date.now();
  const staff = viewer.role === "admin" || viewer.role === "manager";
  const supabase = await createClient();
  const [profile, programs, workouts, running] = await Promise.all([
    supabase.from("profiles").select("full_name, timezone").eq("id", userId).maybeSingle<{ full_name: string | null; timezone: string | null }>(),
    staff
      ? null
      : supabase
          .from("programs")
          .select("id, month_start_date, created_at, program_days(*), exercises(id, name, sets, reps, media_url, order_index, day_id, exercise_library(youtube_url))")
          .eq("kind", "client")
          .eq("client_id", userId)
          .returns<ProgramRow[]>(),
    staff
      ? null
      : supabase
          .from("workouts")
          .select("local_date, program_id, day_number, day_title")
          .eq("client_id", userId)
          .order("finished_at", { ascending: false })
          .limit(LAST_OF)
          .returns<{ local_date: string; program_id: string | null; day_number: number; day_title: string }[]>(),
    staff ? null : loadRunning(supabase, userId),
  ]);
  const fullName = profile.data?.full_name?.trim() || null;
  const initials = initialsOf(fullName ?? "", lang);
  const firstName = fullName?.split(/\s+/)[0] ?? null;
  if (staff) return { kind: "staff", initials, firstName, ...(await loadStaff(supabase, userId, profile.data?.timezone ?? null)) };

  // Not read this time: the page is a public one all the same, and the pill still opens their program.
  if (programs?.error) console.error("[site] the programs could not be read", programs.error.code);
  const listed = (programs?.data ?? []).map(
    (row): Listed => ({
      id: row.id,
      monthStart: row.month_start_date,
      createdAt: row.created_at,
      days: daysOf(row.program_days ?? [], row.exercises ?? [], lang).map((day) => ({ title: day.title, ...(day.daily && { daily: true }) })),
    }),
  );
  const today = localToday(new Date(now), profile.data?.timezone);
  const open = programToOpen(listed, today);
  const days = Object.fromEntries(listed.map((p) => [p.id, p.days]));
  const program: SiteProgram | null = open && {
    id: open.id,
    monthStart: open.monthStart,
    firstName,
    days,
    lastTrained: workouts?.data?.find((w) => counts({ program: w.program_id, dayNumber: w.day_number, dayTitle: w.day_title }, days))?.local_date ?? null,
    today,
    // A finished one has no copy any more: the database sees to that (0027).
    running: runningNow((running?.copies ?? []).map((copy) => runningFrom(copy.program, copy, now)), new Set(), days),
  };
  return {
    kind: "client",
    id: userId,
    initials,
    forget: workouts?.error ? [] : listed.map((p) => p.id),
    own: program && { lang, client: userId, program, words: programWords(lang, program, now) },
  };
});
