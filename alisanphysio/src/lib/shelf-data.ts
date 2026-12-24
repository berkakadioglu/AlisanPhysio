/**
 * Everything the shelf needs, in one go for all clients: never a query per
 * client. The training records (migration 0025) are an extra: without them the
 * strip on top has nothing to say.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "@/lib/i18n";
import { addMonths, localToday } from "@/lib/month";
import type { PainLevel } from "@/lib/pain";
import { trainingDays, type ExerciseWithVideo } from "@/lib/program-detail";
import { initialsOf } from "@/lib/program-home";
import { dayPicture, viewDaysFromTraining, type ViewDay } from "@/lib/programme-view";
import { isMissing } from "@/lib/records";
import { buildShelf, newestPrograms, openMonth, quietClients, shelfMonths, type Shelf, type ShelfPerson, type ShelfProgram } from "@/lib/shelf";
import type { ProgramDay, Role } from "@/lib/types";
import { counts, dailyLast, type DaysByProgram } from "@/lib/workout-days";

const PAGE = 1000;
/** New reports on the strip; the header counts all of them. */
const STRIP_MAX = 6;

export interface ShelfPage {
  /** Everybody Alişan may see, for the search. */
  people: { id: string; name: string; named: boolean; email: string; initials: string; role: Role }[];
  month: string;
  today: string;
  shelf: Shelf;
  /** Who has a program, for each month of the pills. */
  written: Record<string, string[]>;
  /** Reports he has not opened yet, newest first. */
  pain: { id: string; clientId: string; name: string; exercise: string; level: PainLevel }[];
  quiet: { id: string; name: string; days: number }[];
}

/** Supabase answers at most 1000 rows at a time. */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error("Could not load the shelf");
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

/** Days with an exercise; exercises from before there were days are one more. The daily routine is a day, but no workout. */
function countDays(days: { is_daily?: boolean; exercises: { count: number }[] }[], exercises: number): { days: number; workouts: number } {
  const full = days.filter((d) => (d.exercises?.[0]?.count ?? 0) > 0);
  const inDays = full.reduce((sum, d) => sum + d.exercises[0].count, 0);
  const more = exercises > inDays ? 1 : 0;
  return { days: full.length + more, workouts: full.filter((d) => !d.is_daily).length + more };
}

/** So many of a client's newest workouts are looked at to find the last one that counts. */
const LAST_OF = 40;
type LastRow = { program_id: string | null; day_number: number; day_title: string; local_date: string };

/** The days as the client sees them: without exercises there is no day. */
export function programDays(days: ProgramDay[], exercises: ExerciseWithVideo[], lang: Lang): ViewDay[] {
  return viewDaysFromTraining(trainingDays(days, exercises, lang), lang).filter((day) => day.exercises.length > 0);
}

export const firstPicture = (days: readonly ViewDay[]): string | null => {
  for (const day of days) {
    const picture = dayPicture(day);
    if (picture) return picture;
  }
  return null;
};

/**
 * How many programs are still to be written, and for which month: the shelf's
 * own rules (lib/shelf) on as few rows as they need. For the public home page
 * of staff; the shelf itself counts what it shows.
 */
export async function countToWrite(supabase: SupabaseClient, timeZone: string | null, now = new Date()): Promise<{ month: string; count: number }> {
  const today = localToday(now, timeZone);
  const [people, rows] = await Promise.all([
    allRows((from, to) =>
      supabase.from("profiles").select("id, created_at").eq("role", "client").order("id").range(from, to).returns<{ id: string; created_at: string }[]>(),
    ),
    allRows((from, to) =>
      supabase
        .from("programs")
        .select("id, client_id, month_start_date, created_at, exercises(count)")
        .eq("kind", "client")
        // Whoever had one in the two months before is on the shelf.
        .gte("month_start_date", addMonths(`${today.slice(0, 7)}-01`, -2))
        .order("id")
        .range(from, to)
        .returns<{ id: string; client_id: string; month_start_date: string; created_at: string; exercises: { count: number }[] }[]>(),
    ),
  ]);
  const listed: ShelfPerson[] = people.map((p) => ({ id: p.id, name: "", role: "client", createdOn: localToday(new Date(p.created_at), timeZone) }));
  const programs: ShelfProgram[] = rows.map((row) => ({
    id: row.id,
    clientId: row.client_id,
    monthStart: row.month_start_date,
    createdAt: row.created_at,
    // Without an exercise it is not written.
    days: (row.exercises?.[0]?.count ?? 0) > 0 ? 1 : 0,
  }));
  const month = openMonth({ people: listed, programs, today, asked: null });
  return { month, count: buildShelf({ people: listed, programs, pictures: new Map(), month, today }).todo.length };
}

export async function loadShelf(
  supabase: SupabaseClient,
  {
    asked,
    timeZone,
    lang,
    staffToo,
    emails,
    now = new Date(),
  }: {
    /** The month in the address. */
    asked: string | null;
    /** Alişan's. */
    timeZone: string | null;
    lang: Lang;
    /** Staff accounts are listed for admins. */
    staffToo: boolean;
    /** They stand under the names, and instead of one that is missing. */
    emails: Promise<ReadonlyMap<string, string>>;
    now?: Date;
  },
): Promise<ShelfPage> {
  const [profiles, rows, reports, newest, emailOf] = await Promise.all([
    allRows((from, to) =>
      supabase
        .from("profiles")
        .select("id, full_name, role, created_at, timezone")
        .order("id")
        .range(from, to)
        .returns<{ id: string; full_name: string | null; role: Role; created_at: string; timezone: string | null }[]>(),
    ),
    allRows((from, to) =>
      supabase
        .from("programs")
        .select("id, client_id, month_start_date, created_at, exercises(count), program_days(*, exercises(count))")
        .eq("kind", "client")
        .order("month_start_date")
        .order("created_at")
        .order("id")
        .range(from, to)
        .returns<
          {
            id: string;
            client_id: string;
            month_start_date: string;
            created_at: string;
            exercises: { count: number }[];
            program_days: { id: string; title: string | null; order_index: number; is_daily?: boolean; exercises: { count: number }[] }[];
          }[]
        >(),
    ),
    supabase
      .from("pain_reports")
      .select("id, client_id, exercise_name, level")
      .is("seen_at", null)
      .order("reported_at", { ascending: false })
      .limit(STRIP_MAX)
      .returns<{ id: string; client_id: string; exercise_name: string; level: PainLevel }[]>(),
    supabase
      .from("profiles")
      .select("id, workouts(program_id, day_number, day_title, local_date)")
      .eq("role", "client")
      .order("finished_at", { referencedTable: "workouts", ascending: false })
      .limit(LAST_OF, { referencedTable: "workouts" })
      .returns<{ id: string; workouts: LastRow[] }[]>(),
    emails,
  ]);
  for (const { error } of [reports, newest]) {
    if (error && !isMissing(error)) console.error("[shelf] records could not be read", error.code);
  }

  const today = localToday(now, timeZone);
  const listed = profiles.filter((p) => staffToo || p.role === "client");
  const people: ShelfPerson[] = listed.map((p) => ({
    id: p.id,
    name: p.full_name?.trim() || emailOf.get(p.id) || "?",
    role: p.role,
    createdOn: localToday(new Date(p.created_at), timeZone),
  }));
  const programs: ShelfProgram[] = rows.map((row) => ({
    id: row.id,
    clientId: row.client_id,
    monthStart: row.month_start_date,
    createdAt: row.created_at,
    ...countDays(row.program_days ?? [], row.exercises?.[0]?.count ?? 0),
  }));
  // Which recorded workouts were the daily routine (lib/workout-days).
  const daysOf: DaysByProgram = Object.fromEntries(
    rows.map((row) => [
      row.id,
      dailyLast(
        [...(row.program_days ?? [])]
          .filter((d) => (d.exercises?.[0]?.count ?? 0) > 0)
          .sort((a, b) => a.order_index - b.order_index)
          .map((d) => ({ title: d.title ?? "", ...(d.is_daily && { daily: true }) })),
      ),
    ]),
  );
  const lastOf = (workouts: LastRow[] | undefined) =>
    (workouts ?? []).find((w) => counts({ program: w.program_id, dayNumber: w.day_number, dayTitle: w.day_title }, daysOf))?.local_date;

  const month = openMonth({ people, programs, today, asked });
  const covers = await loadPictures(supabase, newestPrograms(programs), lang);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  return {
    people: listed.map((p) => {
      const name = nameOf.get(p.id)!;
      return { id: p.id, name, named: !!p.full_name?.trim(), email: emailOf.get(p.id) ?? "", initials: initialsOf(name, lang), role: p.role };
    }),
    month,
    today,
    shelf: buildShelf({ people, programs, pictures: covers, month, today, lang }),
    written: Object.fromEntries(shelfMonths(today).map((m) => [m, [...new Set(programs.filter((p) => p.monthStart === m).map((p) => p.clientId))]])),
    pain: (reports.data ?? []).map((r) => ({
      id: r.id,
      clientId: r.client_id,
      name: nameOf.get(r.client_id) ?? "?",
      exercise: r.exercise_name,
      level: r.level,
    })),
    quiet: quietClients({
      people,
      programs,
      last: new Map(
        (newest.data ?? []).flatMap((p) => {
          const day = lastOf(p.workouts);
          return day ? [[p.id, day] as const] : [];
        }),
      ),
      today,
    }),
  };
}

/** Per client: a still of their newest program, chosen like the day cards. */
async function loadPictures(supabase: SupabaseClient, programs: ShelfProgram[], lang: Lang): Promise<Map<string, string | null>> {
  if (programs.length === 0) return new Map();
  const clientOf = new Map(programs.map((p) => [p.id, p.clientId]));
  const ids = [...clientOf.keys()];
  const out = new Map<string, string | null>();
  // The ids travel in the address: not too many at once.
  const parts = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, (i + 1) * 100));
  await Promise.all(
    parts.map(async (part) => {
      const { data, error } = await supabase
        .from("programs")
        .select(
          "id, program_days(*), exercises(id, name, sets, reps, media_url, order_index, day_id, exercise_library(youtube_url))",
        )
        .in("id", part)
        .returns<{ id: string; program_days: ProgramDay[]; exercises: ExerciseWithVideo[] }[]>();
      // Without pictures the covers still have their names.
      if (error) console.error("[shelf] pictures could not be read", error.code);
      for (const row of data ?? []) out.set(clientOf.get(row.id)!, firstPicture(programDays(row.program_days ?? [], row.exercises ?? [], lang)));
    }),
  );
  return out;
}
