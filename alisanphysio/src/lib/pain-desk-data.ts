/** Reads what Alişan's pain reports page shows. Staff only: every caller has passed requireStaff. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseAdjustments, type Adjustment } from "@/lib/adjustments";
import { sameExercise } from "@/lib/exercise-key";
import { isLang, type Lang } from "@/lib/i18n";
import { PAIN_COLUMNS, painReport, type PainReport, type PainRow } from "@/lib/pain";
import { exerciseInProgram, reportedExercise } from "@/lib/pain-desk";
import type { ExerciseWithVideo } from "@/lib/program-detail";
import type { ViewDay, ViewExercise } from "@/lib/programme-view";
import { isMissing, isUuid } from "@/lib/records";
import { loadAdjustments } from "@/lib/records-data";
import { programDays } from "@/lib/shelf-data";
import { thisMonthISO } from "@/lib/month";
import type { ProgramDay } from "@/lib/types";
import { effectiveVideo } from "@/lib/youtube";

const LIST_MAX = 100;

export interface DeskReport extends PainReport {
  clientId: string;
  picture: string | null;
}

export interface DeskClient {
  id: string;
  name: string;
  firstName: string;
  lang: Lang;
}

export interface Desk {
  reports: DeskReport[];
  clients: Map<string, DeskClient>;
  /** The active skips and changes of the reports' programs. */
  adjustments: Map<string, Adjustment[]>;
}

type Row = PainRow & { client_id: string };

export async function loadDesk(
  supabase: SupabaseClient,
  { clientId, reportId }: { clientId: string | null; reportId: string | null },
): Promise<Desk> {
  let query = supabase.from("pain_reports").select(PAIN_COLUMNS).order("reported_at", { ascending: false }).limit(LIST_MAX);
  if (clientId) query = query.eq("client_id", clientId);
  const [list, one] = await Promise.all([
    query.returns<Row[]>(),
    // An old one, opened from its address.
    reportId ? supabase.from("pain_reports").select(PAIN_COLUMNS).eq("id", reportId).returns<Row[]>() : Promise.resolve({ data: null, error: null }),
  ]);
  if (list.error && !isMissing(list.error)) throw new Error("Could not load the pain reports");
  const rows = [...(list.data ?? [])];
  for (const row of one.data ?? []) if (!rows.some((r) => r.id === row.id)) rows.push(row);
  if (rows.length === 0) return { reports: [], clients: new Map(), adjustments: new Map() };

  const programs = [...new Set(rows.flatMap((r) => r.program_id ?? []))];
  const found = rows.map(painReport);
  const [people, active, stills] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, language")
      .in("id", [...new Set(rows.map((r) => r.client_id))])
      .returns<{ id: string; full_name: string | null; language: string | null }[]>(),
    programs.length
      ? supabase
          .from("program_adjustments")
          .select("id, program_id, exercise_key, exercise_name, kind, replacement, message, created_at")
          .in("program_id", programs)
          .is("taken_back_at", null)
          .order("created_at", { ascending: true })
          .returns<{ program_id: string }[]>()
      : Promise.resolve({ data: [] }),
    loadStills(supabase, found),
  ]);

  const adjustments = new Map<string, Adjustment[]>();
  for (const row of active.data ?? []) {
    adjustments.set(row.program_id, [...(adjustments.get(row.program_id) ?? []), ...parseAdjustments([row])]);
  }
  return {
    reports: rows.map((row, i) => ({ ...found[i], clientId: row.client_id, picture: stills.get(row.id) ?? null })),
    clients: new Map(
      (people.data ?? []).map((p) => {
        const name = p.full_name?.trim() || "?";
        return [p.id, { id: p.id, name, firstName: name.split(/\s+/)[0], lang: isLang(p.language) ? p.language : "en" }];
      }),
    ),
    adjustments,
  };
}

/** A still for each report, by its id: the video of the client's own program, else the library's. */
export async function loadStills(supabase: SupabaseClient, reports: readonly PainReport[]): Promise<Map<string, string | null>> {
  if (reports.length === 0) return new Map();
  const library = [...new Set(reports.map((r) => r.key).filter(isUuid))];
  const programs = [...new Set(reports.flatMap((r) => r.program ?? []))];
  const own = () =>
    supabase.from("exercises").select("program_id, name, library_id, media_url").in("program_id", programs).not("media_url", "is", null);
  type Own = { program_id: string; name: string; library_id: string | null; media_url: string };
  const [linked, unlinked, videos] = await Promise.all([
    own().in("library_id", library).returns<Own[]>(),
    own().is("library_id", null).returns<Own[]>(),
    supabase.from("exercise_library").select("id, youtube_url").in("id", library).returns<{ id: string; youtube_url: string | null }[]>(),
  ]);
  const rows = [...(linked.data ?? []), ...(unlinked.data ?? [])];
  return new Map(
    reports.map((r) => {
      const video = effectiveVideo(
        rows.find((e) => e.program_id === r.program && sameExercise(r, { name: e.name, libraryId: e.library_id }))?.media_url ?? null,
        videos.data?.find((v) => v.id === r.key)?.youtube_url ?? null,
      );
      return [r.id, !video || video.vertical ? null : video.id];
    }),
  );
}

const PROGRAM_COLUMNS =
  "id, month_start_date, program_days(id, title, order_index), exercises(id, name, sets, reps, instructions, media_url, library_id, order_index, day_id, exercise_library(youtube_url))";

type ProgramRow = { id: string; month_start_date: string; program_days: ProgramDay[]; exercises: ExerciseWithVideo[] };

export interface ProgramPlace {
  programId: string;
  days: ViewDay[];
  active: Adjustment[];
  shown: ViewExercise;
}

/** One program, if it has this exercise. */
export async function findInProgram(
  supabase: SupabaseClient,
  programId: string,
  exercise: { name: string; libraryId: string | null },
  lang: Lang,
): Promise<ProgramPlace | null> {
  const [{ data }, active] = await Promise.all([
    supabase.from("programs").select(PROGRAM_COLUMNS).eq("id", programId).eq("kind", "client").maybeSingle<ProgramRow>(),
    loadAdjustments(supabase, programId),
  ]);
  if (!data) return null;
  const days = programDays(data.program_days ?? [], data.exercises ?? [], lang);
  const shown = exerciseInProgram(exercise, days, active, lang);
  return shown && { programId, days, active, shown };
}

/**
 * Where Alişan can skip or change the reported exercise: the program the client
 * trains with now, or the one of the report when only that one has it and it is
 * not over.
 */
export async function placeOf(
  supabase: SupabaseClient,
  report: Pick<DeskReport, "clientId" | "program" | "key" | "name">,
  lang: Lang,
  timeZone: string | null,
): Promise<ProgramPlace | null> {
  const { data } = await supabase
    .from("programs")
    .select("id, month_start_date, exercises(count)")
    .eq("kind", "client")
    .eq("client_id", report.clientId)
    .order("month_start_date", { ascending: false })
    .returns<{ id: string; month_start_date: string; exercises: { count: number }[] }[]>();
  const programs = (data ?? []).filter((p) => (p.exercises?.[0]?.count ?? 0) > 0);
  const month = thisMonthISO(new Date(), timeZone);
  // As lib/program-home picks the client's home: this month, else the newest one before it.
  const home = programs.find((p) => p.month_start_date <= month);
  const own = programs.find((p) => p.id === report.program && p.month_start_date >= month);
  for (const id of new Set([home?.id, own?.id])) {
    const place = id ? await findInProgram(supabase, id, reportedExercise(report), lang) : null;
    if (place) return place;
  }
  return null;
}
