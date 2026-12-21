/**
 * A client's own address: /<username> (this month) and /<username>/<month>-<year>,
 * with the month in English or Turkish ("december-2026", "aralik-2026"). Pure:
 * the proxy, the page, the share dialog and the PDFs use it.
 */
import { CLIENT_LINK_ORIGIN } from "@/lib/brand";
import type { Lang } from "@/lib/i18n";
import { isUsername, usernameFromName } from "@/lib/username";

const MONTHS: Record<Lang, readonly string[]> = {
  en: ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"],
  tr: ["ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik"],
};

/** "2026-12-01" in Turkish is "aralik-2026". */
export function monthSlug(monthStart: string, lang: Lang): string {
  return `${MONTHS[lang][Number(monthStart.slice(5, 7)) - 1]}-${monthStart.slice(0, 4)}`;
}

/** The month and the language its word is in, or null. Capitals and Turkish letters are fine. */
export function parseMonthSlug(slug: string): { monthStart: string; lang: Lang } | null {
  const match = /^([a-z]+)-(20\d\d)$/.exec(usernameFromName(slug));
  if (!match) return null;
  for (const lang of ["en", "tr"] as const) {
    const month = MONTHS[lang].indexOf(match[1]);
    if (month >= 0) return { monthStart: `${match[2]}-${String(month + 1).padStart(2, "0")}-01`, lang };
  }
  return null;
}

const decoded = (segment: string): string | null => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
};

export interface ClientAddress {
  username: string;
  /** Null: the address without a month. */
  month: { monthStart: string; lang: Lang } | null;
}

/** Reads the parts of an address; null for anything that cannot be one. */
export function parseClientAddress(segments: readonly string[]): ClientAddress | null {
  if (segments.length < 1 || segments.length > 2) return null;
  const username = decoded(segments[0])?.toLowerCase();
  if (!isUsername(username)) return null;
  if (segments.length === 1) return { username, month: null };
  const slug = decoded(segments[1]);
  const month = slug === null ? null : parseMonthSlug(slug);
  return month && { username, month };
}

/** Whether the proxy lets a path through without a session: the page itself asks for one. */
export function isClientAddressPath(pathname: string): boolean {
  return pathname.startsWith("/") && parseClientAddress(pathname.slice(1).split("/")) !== null;
}

export function clientAddressPath(username: string, monthStart: string | null, lang: Lang): string {
  return monthStart ? `/${username}/${monthSlug(monthStart, lang)}` : `/${username}`;
}

/** The address as it is sent and printed. In development it leads to the local server. */
export function clientAddressUrl(username: string, monthStart: string | null, lang: Lang, localOrigin?: string | null): string {
  const origin = process.env.NODE_ENV === "production" || !localOrigin ? CLIENT_LINK_ORIGIN : localOrigin.replace(/\/+$/, "");
  return origin + clientAddressPath(username, monthStart, lang);
}
