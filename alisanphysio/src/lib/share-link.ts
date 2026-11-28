/**
 * Private programme links (/p/<token>): the pure, client-safe pieces shared by
 * the share dialog, the link page and the PDFs. Tokens themselves are made on
 * the server (src/lib/share-token.ts).
 */
import { BRAND, SITE_URL } from "@/lib/brand";
import { formatMonth, t, type Lang } from "@/lib/i18n";
import { isMonthStart } from "@/lib/month";

/** 32 random bytes in base64url are 43 characters; the database CHECK allows up to 128. */
export const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{43,128}$/;

export function isShareToken(value: unknown): value is string {
  return typeof value === "string" && SHARE_TOKEN_RE.test(value);
}

export function sharePath(token: string): string {
  return `/p/${token}`;
}

/**
 * Where links point: always the canonical site in production; in development
 * the local server (so Preview, the PDFs and the QR open what is running).
 */
export function shareOrigin(localOrigin?: string | null): string {
  return process.env.NODE_ENV === "production" || !localOrigin ? SITE_URL : localOrigin;
}

/** The link as sent: on the canonical origin unless another is given (local testing). */
export function shareUrl(token: string, origin: string = SITE_URL): string {
  return `${origin.replace(/\/+$/, "")}${sharePath(token)}`;
}

/** The link as printed (no scheme, no "www."): "trainwithalisan.com/p/…". */
export function displayLink(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "");
}

/** "November" / "Kasım": the month name alone, for the message. */
function monthName(monthStart: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "tr" ? "tr-TR" : "en-CA", { month: "long", timeZone: "UTC" }).format(
    new Date(`${monthStart}T12:00:00Z`),
  );
}

export interface ShareMessageInput {
  lang: Lang;
  firstName: string | null | undefined;
  /** YYYY-MM-01 for a client's month; null for a catalogue programme. */
  monthStart: string | null | undefined;
  title: string;
  link: string;
}

/**
 * The WhatsApp / copy text:
 *   EN "Hi <first name>, your <Month> program is ready. Open it on your phone, the videos play right in the page: <link>"
 *   TR "Selam <ad>, <Ay> programın hazır. Telefonundan aç, videolar sayfanın içinde oynuyor: <link>"
 * Without a first name the greeting is just "Hi," / "Selam,"; a catalogue
 * programme (no month) is named by its title.
 */
export function shareMessage({ lang, firstName, monthStart, title, link }: ShareMessageInput): string {
  const name = (firstName ?? "").trim().split(/\s+/)[0] ?? "";
  const greeting = name ? `${t(lang, "share.msg.hi")} ${name},` : `${t(lang, "share.msg.hi")},`;
  const what = isMonthStart(monthStart)
    ? t(lang, "share.msg.month", { month: monthName(monthStart, lang) })
    : t(lang, "share.msg.titled", { title: title.trim() });
  return `${greeting} ${what} ${t(lang, "share.msg.open")} ${link}`;
}

/** WhatsApp's "pick a chat" link with the message filled in. */
export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * `?day=2` → index 1. Days are addressed by their NUMBER (1-based), never by
 * id (day ids change on every Save). Anything else opens the first day.
 */
export function dayIndexFromParam(param: string | string[] | undefined | null, count: number): number {
  const value = Array.isArray(param) ? param[0] : param;
  if (!value || !/^[1-9]\d{0,2}$/.test(value)) return 0;
  const index = Number(value) - 1;
  return index < count ? index : 0;
}

/** The `day` query value for a day index (the first day keeps a clean URL). */
export function dayParamFor(index: number): string | null {
  return index > 0 ? String(index + 1) : null;
}

/** "<Month> program | Train with Alisan" (a catalogue programme: "<title> | Train with Alisan"). */
export function sharedPageTitle({ lang, monthStart, title }: { lang: Lang; monthStart: string | null; title: string }): string {
  const page = isMonthStart(monthStart)
    ? t(lang, "share.pageTitle", { month: formatMonth(monthStart, lang) })
    : title.trim() || t(lang, "ed.fallback.programme");
  return `${page} | ${BRAND.name}`;
}
