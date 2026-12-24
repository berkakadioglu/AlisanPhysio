import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/admin-auth";
import { loadLibrary } from "@/lib/categories";
import { loadSavedDaysForEditor } from "@/lib/templates";
import { loadDailyReady, loadEditorDays } from "@/lib/program-editor-loader";
import { getLang } from "@/lib/i18n-server";
import { isLang, t } from "@/lib/i18n";
import type { ClientProgram } from "@/lib/types";
import AdminHeader from "@/app/admin/admin-header";
import ProgramEditor from "@/app/admin/program-editor";
import { asEditorDays, dayIndexFromParam } from "@/app/admin/editor/day-ops";
import { loadUsername } from "@/lib/client-username";
import { loadShareState } from "@/lib/share-state";
import { replacedOn } from "@/lib/month-programs";
import { loadMonthPrograms, loadTakenMonths } from "@/lib/month-programs-data";
export default async function EditProgramPage({ params, searchParams }: {
  params: Promise<{ id: string; programId: string }>; searchParams: Promise<{ day?: string | string[]; back?: string }>;
}) {
  const [{ id, programId }, { day, back }, { supabase }, lang] = await Promise.all([params, searchParams, requireStaff(), getLang()]);
  const { data: program } = await supabase.from("programs").select("*").eq("kind", "client").eq("client_id", id).eq("id", programId).maybeSingle<ClientProgram>();
  if (!program) notFound();
  const [days, { exercises: library, categories }, { savedDays, savedDaysFailed }, used, client, share, username, dailyReady] = await Promise.all([
    loadEditorDays(supabase, programId, t(lang, "editor.ungrouped")), loadLibrary(supabase), loadSavedDaysForEditor(supabase),
    loadMonthPrograms(supabase, id),
    supabase.from("profiles").select("full_name, language, timezone").eq("id", id).maybeSingle(),
    loadShareState(supabase, programId),
    loadUsername(supabase, id),
    loadDailyReady(supabase),
  ]);
  const takenMonths = await loadTakenMonths(supabase, used);
  // The client's own address leads to the newest programme of the month: an older one is not sent that way.
  const own = used.find((p) => p.id === programId);
  const sent = own && replacedOn(used, own, client.data?.timezone) ? null : username;
  const language = client.data?.language;
  return <div className="min-h-screen"><AdminHeader /><main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
    {/* `back`: an Undo brought the old version back, so the editor starts again with it. */}
    <ProgramEditor key={`${programId}:${back ?? ""}`} mode="client" clientId={id} clientName={client.data?.full_name ?? null} contentLang={isLang(language) ? language : lang}
      timeZone={client.data?.timezone} programId={programId} initialDayIndex={dayIndexFromParam(day)}
      initial={{ title: program.title, monthStartDate: program.month_start_date, notes: program.notes ?? "", days: asEditorDays(days) }}
      library={library} categories={categories} savedDays={savedDays} savedDaysFailed={savedDaysFailed} takenMonths={takenMonths} share={{ ...share, username: sent }} dailyReady={dailyReady} />
  </main></div>;
}
