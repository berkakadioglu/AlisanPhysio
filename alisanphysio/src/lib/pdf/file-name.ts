import { BRAND } from "@/lib/brand";
import { formatMonth, t, type Lang } from "@/lib/i18n";
import { isMonthStart } from "@/lib/month";

/**
 * PDF download names, in one place. Client-safe (no react-pdf imports): the
 * export routes use it for Content-Disposition, and the "Save as PDF" button
 * uses it as its fallback when a response carries no readable file name.
 *
 *   client programme   Train with Alisan - Deniz - November 2026.pdf
 *                      train-with-alisan_deniz_november-2026.pdf     (ASCII)
 *   catalogue / day    Train with Alisan - Upper body (EN).pdf
 *                      train-with-alisan_upper-body_en.pdf           (ASCII)
 *   phone variant      … (Phone).pdf / … (Telefon).pdf, ASCII _phone / _telefon
 *
 * The month and the "Phone" label are in the PDF's language, not the UI's.
 */

/** The two names a PDF download carries: ASCII for `filename=`, the real name for `filename*=`. */
export interface PdfFileName {
  ascii: string;
  unicode: string;
}

/** What is being exported: a client's month, a catalogue programme, or a saved day. */
export type PdfKind = "client" | "catalog" | "template";
/** The page layout. Only "a4" exists today; "phone" is reserved for the phone PDF. */
export type PdfVariant = "a4" | "phone";

export interface PdfFileNameInput {
  kind: PdfKind;
  lang: Lang;
  /** The client's first name. A full name is fine too: only its first word is used. */
  firstName?: string | null;
  /** First day of the programme month (YYYY-MM-01) — client programmes. */
  monthStart?: string | null;
  /** Programme / saved-day title — catalogue programmes and saved days. */
  title?: string | null;
  variant?: PdfVariant;
}

/** Longest title segment kept in a file name (code points). */
const TITLE_MAX = 80;

/** Filesystem-safe ASCII slug (handles Turkish letters: ş→s, ı→i, ğ→g, İ→i …). */
export function slugify(s: string): string {
  return asciiSlug(s) || "program";
}

/** Like slugify, but "" when nothing survives (so a segment can be left out). */
function asciiSlug(s: string): string {
  return (s || "")
    .toLowerCase()
    .replace(/ı/g, "i") // dotless ı has no NFKD decomposition
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .replace(/_/g, " ")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
}

/**
 * One readable segment of a Unicode file name: keeps every script's letters
 * but drops what Windows / macOS refuse in a name (\ / : * ? " < > |) and
 * control characters, collapses whitespace and caps the length.
 */
function nameSegment(s: string | null | undefined, max = TITLE_MAX): string {
  const clean = (s ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return [...clean].slice(0, max).join("").replace(/[\s.]+$/g, "");
}

/** The first word of a full name ("Ayşe Işıl Öztürk" → "Ayşe"); "" when there is none. */
export function firstNameOf(fullName: string | null | undefined): string {
  return nameSegment(fullName).split(" ")[0] ?? "";
}

/**
 * Which naming an editor export gets: saved days are "template"; a programme
 * with a real month is a client's month, otherwise a catalogue programme.
 */
export function pdfKindFor(kind: unknown, monthStart: unknown): PdfKind {
  if (kind === "template") return "template";
  return isMonthStart(monthStart) ? "client" : "catalog";
}

export function pdfFileName(input: PdfFileNameInput): PdfFileName {
  const { kind, lang } = input;
  const variant = input.variant ?? "a4";
  const brand = BRAND.name;
  const brandSlug = asciiSlug(brand);

  const phone = variant === "phone" ? t(lang, "pdf.file.phone") : null;
  const unicodeTail = phone ? ` (${phone}).pdf` : ".pdf";
  const asciiTail = phone ? `_${asciiSlug(phone)}.pdf` : ".pdf";

  if (kind === "client" && isMonthStart(input.monthStart)) {
    const month = formatMonth(input.monthStart, lang);
    const first = firstNameOf(input.firstName);
    const firstSlug = asciiSlug(first);
    const unicode = [brand, first, month].filter(Boolean).join(" - ");
    const ascii = [brandSlug, firstSlug, asciiSlug(month)].filter(Boolean).join("_");
    return { unicode: unicode + unicodeTail, ascii: ascii + asciiTail };
  }

  // Catalogue programme or saved day (and a client programme without a month).
  const fallback = t(lang, kind === "template" ? "ed.fallback.savedDay" : "ed.fallback.programme");
  const title = nameSegment(input.title) || fallback;
  const tag = lang.toUpperCase();
  return {
    unicode: `${brand} - ${title} (${tag})${unicodeTail}`,
    ascii: `${brandSlug}_${asciiSlug(title) || asciiSlug(fallback)}_${lang}${asciiTail}`,
  };
}
