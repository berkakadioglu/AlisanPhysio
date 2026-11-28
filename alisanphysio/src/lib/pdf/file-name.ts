import { BRAND } from "@/lib/brand";
import { formatMonth, t, type Lang } from "@/lib/i18n";
import { isMonthStart } from "@/lib/month";

/**
 * PDF download names, in one place. Client-safe (no react-pdf imports): the
 * export routes use it for Content-Disposition, and the "Save as PDF" button
 * uses it as its fallback when a response carries no readable file name.
 *
 *   client programme   Train with Alisan - Deniz - Kasım 2026.pdf
 *   catalogue / day    Train with Alisan - Upper body (EN).pdf
 *   phone variant      … (Phone).pdf / … (Telefon).pdf
 *
 * The month and the "Phone" label are in the PDF's language, not the UI's.
 * The ASCII fallback (`filename=`, which iPad Safari uses) is the same
 * readable name with Turkish letters transliterated and anything else outside
 * printable ASCII removed: "Train with Alisan - Deniz - Kasim 2026.pdf".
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

/** Turkish letters NFKD does not fold the way people expect (ı, İ) — and the rest, explicitly. */
const TURKISH_ASCII: Readonly<Record<string, string>> = {
  ç: "c", Ç: "C", ğ: "g", Ğ: "G", ı: "i", İ: "I", ö: "o", Ö: "O", ş: "s", Ş: "S", ü: "u", Ü: "U",
};

/**
 * A readable ASCII version of a name segment: Turkish letters transliterated,
 * other accents folded (é→e), dashes and "×" spelled in ASCII, anything else
 * outside printable ASCII removed, spacing collapsed.
 */
function asciiSegment(s: string): string {
  return s
    .replace(/[çÇğĞıİöÖşŞüÜ]/g, (c) => TURKISH_ASCII[c])
    .replace(/[‐-―−]/g, "-")
    .replace(/×/g, "x")
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whether a segment has anything worth naming a file after (a letter or a digit). */
const hasWords = (s: string) => /[\p{L}\p{N}]/u.test(s);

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
  const tail = variant === "phone" ? ` (${t(lang, "pdf.file.phone")}).pdf` : ".pdf";

  /** Both names from the same segments; a segment with nothing left in ASCII drops out of that name only. */
  const named = (segments: string[], suffix = ""): PdfFileName => ({
    unicode: segments.filter(Boolean).join(" - ") + suffix + tail,
    // The suffix and tail are ASCII by construction (" (EN)", " (Telefon).pdf").
    ascii: segments.map(asciiSegment).filter(Boolean).join(" - ") + (suffix + tail).replace(/[^\x20-\x7e]/g, ""),
  });

  if (kind === "client" && isMonthStart(input.monthStart)) {
    return named([BRAND.name, firstNameOf(input.firstName), formatMonth(input.monthStart, lang)]);
  }

  // Catalogue programme or saved day (and a client programme without a month).
  const fallback = t(lang, kind === "template" ? "ed.fallback.savedDay" : "ed.fallback.programme");
  const typed = nameSegment(input.title);
  const title = hasWords(typed) ? typed : fallback;
  const asciiTitle = hasWords(asciiSegment(title)) ? title : fallback;
  const names = named([BRAND.name, title], ` (${lang.toUpperCase()})`);
  // A title with no ASCII letters (another script) falls back in the ASCII name only.
  return asciiTitle === title ? names : { ...names, ascii: named([BRAND.name, asciiTitle], ` (${lang.toUpperCase()})`).ascii };
}
