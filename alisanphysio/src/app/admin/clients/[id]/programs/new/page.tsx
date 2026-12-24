import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/lib/admin-auth";
import { loadLibrary } from "@/lib/categories";
import { loadSavedDaysForEditor } from "@/lib/templates";
import { nextMonthISO, thisMonthISO } from "@/lib/month";
import { inOrder, programOfMonth, replacedOn, untilText, type MonthProgram } from "@/lib/month-programs";
import { loadMonthPrograms, loadTakenMonths } from "@/lib/month-programs-data";
import { daysCount, exercisesCount, isLang, monthTitle, t, type Lang } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { loadDailyReady, loadEditorDays } from "@/lib/program-editor-loader";
import type { EditorDay } from "@/lib/program-editor-model";
import { daysFromPicks, parseDaysParam } from "@/lib/saved-day-picks";
import { assignHref, monthParam, newProgramMonth } from "@/lib/shelf";
import type { Program } from "@/lib/types";
import AdminHeader from "@/app/admin/admin-header";
import ProgramEditor from "@/app/admin/program-editor";
import { asEditorDays } from "@/app/admin/editor/day-ops";
import NewProgrammeChooser, { type ProgrammeChoice } from "./new-programme-chooser";

type Query = { copyFrom?: string; days?: string | string[]; start?: string; month?: string; second?: string };

type ProgramRow = {
  id: string;
  title: string;
  month_start_date: string;
  created_at: string;
  exercises: { count: number }[];
  program_days: { title: string | null; order_index: number; is_daily?: boolean }[];
};

/** "November" (the month alone, in the UI language). */
function monthName(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang, { month: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
}

/** "2 days · Upper body · Lower body · Daily routine · 49 exercises" */
function programmeSummary(p: ProgramRow, lang: Lang): string {
  const all = [...(p.program_days ?? [])].sort((a, b) => a.order_index - b.order_index);
  const days = all.filter((d) => !d.is_daily);
  const titled = days.map((d) => d.title?.trim() ?? "").filter(Boolean);
  if (days.length < all.length) titled.push(t(lang, "daily.title"));
  return [daysCount(lang, days.length), ...titled, exercisesCount(lang, p.exercises?.[0]?.count ?? 0)].join(" · ");
}

/**
 * New programme for a client. Without parameters it is the choice page
 * ("Continue from <month>", build it from saved days, or a catalogue
 * programme). With ?copyFrom=<programme>, ?days=<saved day ids | blank,…> or
 * ?start=blank it is the editor, prefilled with copies; nothing is written
 * until Save. ?month=2027-01 (from the shelf) goes along on every path; without
 * it, or when that month is written already, a copy is for the month after its
 * source and anything else for the first month without a programme. With
 * ?second=1 the month may have a programme: this one is written beside it.
 */
export default async function NewProgramPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Query>;
}) {
  const [{ id }, query, { supabase }, lang] = await Promise.all([params, searchParams, requireStaff(), getLang()]);
  const { data: client } = await supabase
    .from("profiles")
    .select("id, full_name, language, timezone, role")
    .eq("id", id)
    .maybeSingle<{ id: string; full_name: string | null; language: string | null; timezone: string | null; role: string }>();
  if (!client) notFound();
  const clientName = client.full_name?.trim() || t(lang, "catalog.unnamedClient");
  const copyFrom = typeof query.copyFrom === "string" ? query.copyFrom : undefined;
  const tokens = parseDaysParam(query.days);
  const asked = monthParam(query.month);
  const editing = Boolean(copyFrom) || tokens.length > 0 || query.start === "blank";

  if (!editing) {
    const [{ savedDays, savedDaysFailed }, programs] = await Promise.all([
      loadSavedDaysForEditor(supabase),
      supabase
        .from("programs")
        .select("id, title, month_start_date, created_at, exercises(count), program_days(*)")
        .eq("kind", "client")
        .eq("client_id", id)
        .order("month_start_date", { ascending: false })
        .order("created_at", { ascending: false })
        .returns<ProgramRow[]>(),
    ]);
    if (programs.error) throw new Error("Could not load programmes");
    const rows = (programs.data ?? [])
      .map((row): MonthProgram & { row: ProgramRow } => ({
        id: row.id, monthStart: row.month_start_date, createdAt: row.created_at, days: row.exercises?.[0]?.count ?? 0, row,
      }))
      .sort((a, b) => inOrder(b, a));
    const used = rows.map((p) => p.monthStart);
    const free = asked && !used.includes(asked) ? asked : null;
    const month = newProgramMonth({ asked, used, copyOf: null, timeZone: client.timezone });
    const thisMonth = thisMonthISO(new Date(), client.timezone);
    // The last month's programme goes first: the newest one that was written for it.
    const latest = rows.length > 0 ? programOfMonth(rows, rows[0].monthStart) : null;
    const choices: ProgrammeChoice[] = [...(latest ? [latest] : []), ...rows.filter((p) => p !== latest)].map((p) => {
      const until = replacedOn(rows, p, client.timezone);
      return {
        id: p.id,
        title: until ? `${p.row.title}, ${untilText(lang, until)}` : p.row.title,
        month: p.monthStart,
        when: p.monthStart < thisMonth ? "past" : p.monthStart === thisMonth ? "now" : "later",
        from: monthName(p.monthStart, lang),
        to: monthName(free ?? nextMonthISO(p.monthStart), lang),
        summary: programmeSummary(p.row, lang),
      };
    });
    return (
      <div className="min-h-screen">
        <AdminHeader />
        <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
          <NewProgrammeChooser
            clientId={id}
            clientName={clientName}
            month={free}
            monthLabel={monthTitle(month, lang)}
            programmes={choices}
            savedDays={savedDays}
            savedDaysFailed={savedDaysFailed}
            allowCatalogue={client.role === "client"}
          />
        </main>
      </div>
    );
  }

  const [{ exercises: library, categories }, { savedDays, savedDaysFailed }, used, dailyReady] = await Promise.all([
    loadLibrary(supabase),
    loadSavedDaysForEditor(supabase),
    loadMonthPrograms(supabase, id),
    loadDailyReady(supabase),
  ]);
  const usedMonths = used.map((p) => p.monthStart);
  // "New program for December": December is taken, and that is what he wants.
  const second = query.second === "1" && asked !== null && usedMonths.includes(asked) ? asked : null;
  let month = second ?? newProgramMonth({ asked, used: usedMonths, copyOf: null, timeZone: client.timezone });
  let notes = "";
  let days: EditorDay[] = [];
  let missing = 0;
  if (copyFrom) {
    // A copy source is explicitly either this client's programme OR a catalogue.
    const { data: own } = await supabase.from("programs").select("*").eq("kind", "client").eq("client_id", id).eq("id", copyFrom).maybeSingle<Program>();
    const { data: catalog } = own ? { data: null } : await supabase.from("programs").select("*").eq("kind", "catalog").eq("id", copyFrom).maybeSingle<Program>();
    const source = own ?? catalog;
    if (!source) notFound();
    if (source.kind === "catalog") redirect(assignHref(source.id, id, asked));
    if (source.kind === "client" && !second) month = newProgramMonth({ asked, used: usedMonths, copyOf: source.month_start_date });
    days = asEditorDays(await loadEditorDays(supabase, source.id, t(lang, "editor.ungrouped")));
    notes = source.notes ?? "";
  } else if (tokens.length > 0) {
    ({ days, missing } = daysFromPicks(tokens, savedDays));
  }
  return (
    <div className="min-h-screen">
      <AdminHeader />
      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
        {missing > 0 && (
          <p role="status" className="mb-5 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground">
            {t(lang, "np.missing")}
          </p>
        )}
        <ProgramEditor
          mode="client"
          clientId={id}
          clientName={client.full_name}
          contentLang={isLang(client.language) ? client.language : lang}
          timeZone={client.timezone}
          initial={{ title: monthTitle(month, lang), monthStartDate: month, notes, days }}
          library={library}
          categories={categories}
          savedDays={savedDays}
          savedDaysFailed={savedDaysFailed}
          takenMonths={await loadTakenMonths(supabase, used)}
          secondFor={second}
          dailyReady={dailyReady}
        />
      </main>
    </div>
  );
}
