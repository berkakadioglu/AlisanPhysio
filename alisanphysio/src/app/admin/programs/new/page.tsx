import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/admin-auth";
import { loadLibrary } from "@/lib/categories";
import { loadSavedDaysForEditor } from "@/lib/templates";
import { loadEditorDays } from "@/lib/program-editor-loader";
import type { EditorDay } from "@/lib/program-editor-model";
import { daysFromPicks } from "@/lib/saved-day-picks";
import { loadCatalogClients } from "@/lib/catalog-programs";
import {
  libraryEditorKey,
  libraryNewMode,
  libraryTitle,
  loadSourceProgrammes,
  sourceClientRows,
  type LibraryNewQuery,
} from "@/lib/programmes-library";
import { formatMonth, t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import type { ClientProgram } from "@/lib/types";
import AdminHeader from "@/app/admin/admin-header";
import ProgramEditor from "@/app/admin/program-editor";
import { asEditorDays } from "@/app/admin/editor/day-ops";
import LibraryChooser from "./library-chooser";

export async function generateMetadata(): Promise<Metadata> {
  return { title: t(await getLang(), "np.title") };
}

type SourceRow = Pick<ClientProgram, "id" | "client_id" | "title" | "month_start_date">;

const notice = "mb-5 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground";

/**
 * New programme in the Programmes library. Without parameters it is the
 * choice page (blank, from saved days, from a client's programme). With
 * ?start=blank, ?days=<saved day ids | blank,…> or ?from=<client programme>
 * it is the catalogue editor, prefilled with copies; nothing is written until
 * Save there. A ?from copy keeps the days and their saved-day links (as the
 * client page's ?copyFrom does) but never the notes, and takes the source's
 * title only when it is more than a month name.
 */
export default async function NewLibraryProgramPage({ searchParams }: { searchParams: Promise<LibraryNewQuery> }) {
  const [query, { supabase }, lang] = await Promise.all([searchParams, requireStaff(), getLang()]);
  const mode = libraryNewMode(query);

  if (mode.kind === "chooser") {
    // Clients only (role "client"): staff and the hidden manager role are never offered.
    const [{ savedDays, savedDaysFailed }, clients, programmes] = await Promise.all([
      loadSavedDaysForEditor(supabase),
      loadCatalogClients(supabase),
      loadSourceProgrammes(supabase),
    ]);
    return (
      <div className="min-h-screen">
        <AdminHeader container="max-w-6xl" />
        <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
          <LibraryChooser
            clients={sourceClientRows(clients, programmes, lang)}
            savedDays={savedDays}
            savedDaysFailed={savedDaysFailed}
          />
        </main>
      </div>
    );
  }

  // ?from: only a CLIENT programme can be saved to the library; anything else is not found.
  let source: SourceRow | null = null;
  if (mode.kind === "from") {
    if (!mode.id) notFound();
    const found = await supabase
      .from("programs")
      .select("id, client_id, title, month_start_date")
      .eq("kind", "client")
      .eq("id", mode.id)
      .maybeSingle<SourceRow>();
    if (found.error) throw new Error("Could not load the programme");
    if (!found.data) notFound();
    source = found.data;
  }
  const [{ exercises: library, categories }, { savedDays, savedDaysFailed }, sourceDays, owner] = await Promise.all([
    loadLibrary(supabase),
    loadSavedDaysForEditor(supabase),
    source ? loadEditorDays(supabase, source.id, t(lang, "editor.ungrouped")) : null,
    source
      ? supabase.from("profiles").select("full_name").eq("id", source.client_id).maybeSingle<{ full_name: string | null }>()
      : null,
  ]);

  let title = "";
  let days: EditorDay[] = [];
  let missing = 0;
  let copyOf: string | null = null;
  if (source && sourceDays) {
    // The days as ?copyFrom copies them (saved-day links kept); notes stay out.
    days = asEditorDays(sourceDays);
    title = libraryTitle(source.title, source.month_start_date);
    const name = owner?.data?.full_name?.trim() || t(lang, "catalog.unnamedClient");
    copyOf = t(lang, "pl.copyOf", { source: `${name} · ${formatMonth(source.month_start_date, lang)}` });
  } else if (mode.kind === "days") {
    ({ days, missing } = daysFromPicks(mode.tokens, savedDays));
  }

  return (
    <div className="min-h-screen">
      <AdminHeader container="max-w-6xl" />
      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
        {copyOf && <p className={notice}>{copyOf}</p>}
        {missing > 0 && (
          <p role="status" className={notice}>
            {t(lang, "np.missing")}
          </p>
        )}
        <ProgramEditor
          key={libraryEditorKey(mode)}
          mode="catalog"
          clientId={null}
          contentLang={lang}
          initial={{ title, monthStartDate: "", notes: "", days }}
          library={library}
          categories={categories}
          savedDays={savedDays}
          savedDaysFailed={savedDaysFailed}
        />
      </main>
    </div>
  );
}
