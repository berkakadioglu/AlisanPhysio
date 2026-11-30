import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/lib/admin-auth";
import { loadLibrary } from "@/lib/categories";
import { loadSavedDaysForEditor } from "@/lib/templates";
import { defaultNewMonth, nextMonthISO } from "@/lib/month";
import { monthName, requestedNewMonth } from "@/lib/admin-client-programmes";
import { daysCount, exercisesCount, isLang, monthTitle, t, type Lang } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { loadEditorDays } from "@/lib/program-editor-loader";
import type { EditorDay } from "@/lib/program-editor-model";
import { daysFromPicks, parseDaysParam } from "@/lib/saved-day-picks";
import type { Program } from "@/lib/types";
import AdminHeader from "@/app/admin/admin-header";
import ProgramEditor from "@/app/admin/program-editor";
import { asEditorDays } from "@/app/admin/editor/day-ops";
import NewProgrammeChooser, { type ProgrammeChoice } from "./new-programme-chooser";

type Query = { copyFrom?: string; days?: string | string[]; start?: string; month?: string | string[] };

type ProgramRow = {
  id: string;
  title: string;
  month_start_date: string;
  exercises: { count: number }[];
  program_days: { title: string | null; order_index: number }[];
};

/** "3 days · Upper body · Lower body · 49 exercises" */
function programmeSummary(p: ProgramRow, lang: Lang): string {
  const days = [...(p.program_days ?? [])].sort((a, b) => a.order_index - b.order_index);
  const titled = days.map((d) => d.title?.trim() ?? "").filter(Boolean);
  return [daysCount(lang, days.length), ...titled, exercisesCount(lang, p.exercises?.[0]?.count ?? 0)].join(" · ");
}

/**
 * New programme for a client. Without parameters it is the choice page
 * ("Continue from <month>", build it from saved days, or a catalogue
 * programme). With ?copyFrom=<programme>, ?days=<saved day ids | blank,…> or
 * ?start=blank it is the editor, prefilled with copies; nothing is written
 * until Save. The month: ?month=YYYY-MM-01 (the client page's "Copy to" and
 * empty-slot links) when it is the first of a month, not before the current
 * month (client's time zone) and not taken; otherwise a copy is for the
 * month after its source, anything else for the first month without a
 * programme. The choice page passes ?month on to the editor links.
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
  const editing = Boolean(copyFrom) || tokens.length > 0 || query.start === "blank";

  if (!editing) {
    const [{ savedDays, savedDaysFailed }, programs] = await Promise.all([
      loadSavedDaysForEditor(supabase),
      supabase
        .from("programs")
        .select("id, title, month_start_date, exercises(count), program_days(title, order_index)")
        .eq("kind", "client")
        .eq("client_id", id)
        .order("month_start_date", { ascending: false })
        .returns<ProgramRow[]>(),
    ]);
    if (programs.error) throw new Error("Could not load programmes");
    const rows = programs.data ?? [];
    const taken = rows.map((p) => p.month_start_date);
    const requested = requestedNewMonth(query.month, taken, new Date(), client.timezone);
    const month = requested ?? defaultNewMonth(taken, new Date(), client.timezone);
    const choices: ProgrammeChoice[] = rows.map((p) => ({
      id: p.id,
      title: p.title,
      from: monthName(p.month_start_date, lang),
      to: monthName(requested ?? nextMonthISO(p.month_start_date), lang),
      summary: programmeSummary(p, lang),
    }));
    return (
      <div className="min-h-screen">
        <AdminHeader container="max-w-6xl" />
        <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
          <NewProgrammeChooser
            clientId={id}
            clientName={clientName}
            monthLabel={monthTitle(month, lang)}
            month={requested}
            programmes={choices}
            savedDays={savedDays}
            savedDaysFailed={savedDaysFailed}
            allowCatalogue={client.role === "client"}
          />
        </main>
      </div>
    );
  }

  const [{ exercises: library, categories }, { savedDays, savedDaysFailed }, used] = await Promise.all([
    loadLibrary(supabase),
    loadSavedDaysForEditor(supabase),
    supabase.from("programs").select("month_start_date").eq("kind", "client").eq("client_id", id),
  ]);
  if (used.error) throw new Error("Could not load programme months");
  const usedMonths = (used.data ?? []).map((p) => p.month_start_date as string);
  const requested = requestedNewMonth(query.month, usedMonths, new Date(), client.timezone);
  let month = requested ?? defaultNewMonth(usedMonths, new Date(), client.timezone);
  let notes = "";
  let days: EditorDay[] = [];
  let missing = 0;
  if (copyFrom) {
    // A copy source is explicitly either this client's programme OR a catalogue.
    const { data: own } = await supabase.from("programs").select("*").eq("kind", "client").eq("client_id", id).eq("id", copyFrom).maybeSingle<Program>();
    const { data: catalog } = own ? { data: null } : await supabase.from("programs").select("*").eq("kind", "catalog").eq("id", copyFrom).maybeSingle<Program>();
    const source = own ?? catalog;
    if (!source) notFound();
    if (source.kind === "catalog") redirect(`/admin/programs/${source.id}/assign?client=${id}`);
    if (source.kind === "client") month = requested ?? nextMonthISO(source.month_start_date);
    days = asEditorDays(await loadEditorDays(supabase, source.id, t(lang, "editor.ungrouped")));
    notes = source.notes ?? "";
  } else if (tokens.length > 0) {
    ({ days, missing } = daysFromPicks(tokens, savedDays));
  }
  return (
    <div className="min-h-screen">
      <AdminHeader container="max-w-6xl" />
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
          usedMonths={usedMonths}
        />
      </main>
    </div>
  );
}
