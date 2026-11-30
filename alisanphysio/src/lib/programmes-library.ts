import type { SupabaseClient } from "@supabase/supabase-js";
import { isProgramId } from "@/lib/catalog-programs";
import { daysCount, formatMonth, programmesCount, t, type Lang } from "@/lib/i18n";
import { titleIsMonth } from "@/lib/program-detail";
import { parseDaysParam } from "@/lib/saved-day-picks";

/**
 * "New programme" in the Programmes library (/admin/programs/new). Pure, so
 * the page, the chooser and the Node tests share one set of rules: which
 * starting point a URL asks for, the copy's title, and the "From a client's
 * programme" rows (clients by name, their programmes newest first).
 */

export type LibraryNewQuery = {
  from?: string | string[];
  days?: string | string[];
  start?: string | string[];
};

/**
 * What /admin/programs/new shows. `from` wins over `days`, `days` over
 * `start=blank` (the client page's order: copy, saved days, blank). A `from`
 * that is not a programme id is kept as `id: null` so the page answers 404
 * instead of quietly showing the chooser.
 */
export type LibraryNewMode =
  | { kind: "chooser" }
  | { kind: "blank" }
  | { kind: "days"; tokens: string[] }
  | { kind: "from"; id: string | null };

const firstValue = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export function libraryNewMode(query: LibraryNewQuery): LibraryNewMode {
  const from = firstValue(query.from);
  if (typeof from === "string" && from.trim() !== "") {
    const id = from.trim();
    return { kind: "from", id: isProgramId(id) ? id : null };
  }
  const tokens = parseDaysParam(query.days);
  if (tokens.length > 0) return { kind: "days", tokens };
  if (firstValue(query.start) === "blank") return { kind: "blank" };
  return { kind: "chooser" };
}

/** Editor key: a different starting point is a fresh editor, never stale state. */
export function libraryEditorKey(mode: Exclude<LibraryNewMode, { kind: "chooser" }>): string {
  if (mode.kind === "from") return `from:${mode.id ?? ""}`;
  if (mode.kind === "days") return `days:${mode.tokens.join(",")}`;
  return "blank";
}

/**
 * The library copy's title: the client programme's own title, or empty when
 * that title is only its month ("November 2026" / "Kasım 2026"), so the coach
 * names the reusable programme instead of saving a month as its name.
 */
export function libraryTitle(title: string | null | undefined, monthStart: string): string {
  const trimmed = (title ?? "").trim();
  if (!trimmed) return "";
  return titleIsMonth(trimmed, monthStart) ? "" : trimmed;
}

/** One client programme in the chooser. */
export interface SourceProgramme {
  id: string;
  /** "November 2026" */
  month: string;
  /** The programme's title when it is more than its month, else null. */
  title: string | null;
  /** "3 days · Upper body · Lower body" */
  summary: string;
}

/** A client with at least one programme, programmes newest first. */
export interface SourceClient {
  id: string;
  name: string;
  /** "3 programmes · latest November 2026" */
  detail: string;
  programmes: SourceProgramme[];
}

export interface SourceClientInput {
  id: string;
  full_name: string | null;
}

export interface SourceProgrammeInput {
  id: string;
  client_id: string;
  title: string | null;
  month_start_date: string;
  program_days: { title: string | null; order_index: number }[] | null;
}

/**
 * Every client programme with its day titles, newest month first, paged so
 * Supabase's row cap cannot silently drop any. Staff-only (the page calls
 * requireStaff first); the rows of non-clients are dropped by sourceClientRows.
 */
export async function loadSourceProgrammes(supabase: SupabaseClient): Promise<SourceProgrammeInput[]> {
  const rows: SourceProgrammeInput[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("programs")
      .select("id, client_id, title, month_start_date, program_days(title, order_index)")
      .eq("kind", "client")
      .order("month_start_date", { ascending: false })
      .order("id")
      .range(offset, offset + 999)
      .returns<SourceProgrammeInput[]>();
    if (error) throw new Error("Could not load client programmes", { cause: error });
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

/** "3 days · Upper body · Lower body" (day titles in day order, blank titles left out). */
export function sourceSummary(days: SourceProgrammeInput["program_days"], lang: Lang): string {
  const ordered = [...(days ?? [])].sort((a, b) => a.order_index - b.order_index);
  const titled = ordered.map((d) => d.title?.trim() ?? "").filter(Boolean);
  return [daysCount(lang, ordered.length), ...titled].join(" · ");
}

/**
 * The chooser's rows. `clients` are the profiles with role "client" (the page
 * never passes staff); a programme of anyone else is dropped, and so is a
 * client without programmes. Clients sort by name in the UI language,
 * programmes newest month first.
 */
export function sourceClientRows(
  clients: readonly SourceClientInput[],
  programmes: readonly SourceProgrammeInput[],
  lang: Lang,
): SourceClient[] {
  const byClient = new Map<string, SourceProgrammeInput[]>();
  for (const client of clients) byClient.set(client.id, []);
  for (const programme of programmes) byClient.get(programme.client_id)?.push(programme);
  const collator = new Intl.Collator(lang === "tr" ? "tr" : "en", { sensitivity: "base" });
  const unnamed = t(lang, "catalog.unnamedClient");
  return clients
    .map((client) => {
      const own = [...(byClient.get(client.id) ?? [])].sort(
        (a, b) => b.month_start_date.localeCompare(a.month_start_date) || a.id.localeCompare(b.id),
      );
      return {
        id: client.id,
        name: client.full_name?.trim() || unnamed,
        detail: own.length
          ? `${programmesCount(lang, own.length)} · ${t(lang, "pl.latest", { month: formatMonth(own[0].month_start_date, lang) })}`
          : "",
        programmes: own.map((p) => ({
          id: p.id,
          month: formatMonth(p.month_start_date, lang),
          title: libraryTitle(p.title, p.month_start_date) || null,
          summary: sourceSummary(p.program_days, lang),
        })),
      };
    })
    .filter((client) => client.programmes.length > 0)
    .sort((a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id));
}

/**
 * A name as the search compares it: case, spacing and accents ignored, and
 * Turkish letters folded ("Işıl" and "ISIL" both match "isil", "Ayşe" matches
 * "ayse").
 */
export function nameSearchKey(value: string): string {
  return value
    .trim()
    .replace(/\s+/gu, " ")
    .toLocaleLowerCase("en-US")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ı/gu, "i")
    .normalize("NFC");
}

/** Without a search, the first few clients; "Show all" lists the rest. */
export const SOURCE_CLIENTS_SHOWN = 10;

/**
 * The clients the chooser lists for a search: every word of the search must
 * appear in the name. An empty search lists the first SOURCE_CLIENTS_SHOWN
 * (all of them with `showAll`) and says how many more there are.
 */
export function visibleSourceClients<T extends { name: string }>(
  rows: readonly T[],
  query: string,
  showAll = false,
): { visible: T[]; hidden: number } {
  const words = nameSearchKey(query).split(" ").filter(Boolean);
  if (words.length > 0) {
    const visible = rows.filter((row) => {
      const key = nameSearchKey(row.name);
      return words.every((word) => key.includes(word));
    });
    return { visible, hidden: 0 };
  }
  if (showAll || rows.length <= SOURCE_CLIENTS_SHOWN) return { visible: [...rows], hidden: 0 };
  return { visible: rows.slice(0, SOURCE_CLIENTS_SHOWN), hidden: rows.length - SOURCE_CLIENTS_SHOWN };
}
