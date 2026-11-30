/**
 * The admin client page's programme layout, as pure functions (no React, no
 * database): which programme fills This month / Next month in the client's
 * time zone, the Later and Past lists, where "Copy to <next month>" goes, the
 * next free month, and the new-programme page's ?month= rule. One programme a
 * month (the programs_client_month_uidx unique index): nothing here ever
 * targets a month that already has one.
 */
import type { Lang } from "@/lib/i18n";
import { isMonthStart, nextMonthISO, thisMonthISO, localToday } from "@/lib/month";

/** The fields the layout needs from a client programme row. */
export interface MonthRow {
  id: string;
  month_start_date: string;
}

export interface ClientProgrammeLayout<T extends MonthRow> {
  /** YYYY-MM-01 of today in the client's time zone. */
  thisMonth: string;
  /** The month after thisMonth. */
  nextMonth: string;
  /** This month's programme (the slot), or null: an empty slot. */
  current: T | null;
  /** Next month's programme (the slot), or null: an empty slot. */
  next: T | null;
  /** After next month, soonest first. */
  later: T[];
  /** Before this month, newest first. */
  past: T[];
}

/** Past shows this many rows, then "Show all (N)". */
export const PAST_VISIBLE = 6;

const byMonthAsc = (a: MonthRow, b: MonthRow) =>
  a.month_start_date < b.month_start_date ? -1 : a.month_start_date > b.month_start_date ? 1 : 0;

/**
 * Splits a client's programmes into the two slots, Later and Past, with
 * today's bucket logic (calendar month in the client's IANA time zone).
 * Rows with a malformed month are left out. The unique index allows one
 * programme a month; should a second one ever exist it is listed under Later
 * (or Past) rather than hidden.
 */
export function layoutClientProgrammes<T extends MonthRow>(
  rows: readonly T[],
  now = new Date(),
  timeZone?: string | null,
): ClientProgrammeLayout<T> {
  const thisMonth = thisMonthISO(now, timeZone);
  const nextMonth = nextMonthISO(thisMonth);
  let current: T | null = null;
  let next: T | null = null;
  const later: T[] = [];
  const past: T[] = [];
  for (const row of [...rows].filter((r) => isMonthStart(r.month_start_date)).sort(byMonthAsc)) {
    const month = row.month_start_date;
    if (month < thisMonth) past.push(row);
    else if (month === thisMonth && !current) current = row;
    else if (month === nextMonth && !next) next = row;
    else later.push(row);
  }
  past.reverse();
  return { thisMonth, nextMonth, current, next, later, past };
}

/** The latest programme (by month) strictly before `month`, or null. */
export function latestBefore<T extends MonthRow>(rows: readonly T[], month: string): T | null {
  let best: T | null = null;
  for (const row of rows) {
    if (!isMonthStart(row.month_start_date) || row.month_start_date >= month) continue;
    if (!best || row.month_start_date > best.month_start_date) best = row;
  }
  return best;
}

/** The first month after `after` without a programme. */
export function nextFreeMonth(usedMonths: Iterable<string>, after: string): string {
  const used = new Set(usedMonths);
  let month = nextMonthISO(after);
  while (used.has(month)) month = nextMonthISO(month);
  return month;
}

export const clientHref = (clientId: string) => `/admin/clients/${clientId}`;
export const editHref = (clientId: string, programId: string) =>
  `/admin/clients/${clientId}/programs/${programId}/edit`;
export const viewAsClientHref = (clientId: string, programId: string) =>
  `/admin/clients/${clientId}/view/${programId}`;
/** A5: the catalogue copy of a client programme (agent-built page). */
export const libraryCopyHref = (programId: string) => `/admin/programs/new?from=${programId}`;

/** The new-programme page: the chooser, or the editor with ?copyFrom. */
export function newProgrammeHref(clientId: string, query: { copyFrom?: string; month?: string } = {}): string {
  const params = new URLSearchParams();
  if (query.copyFrom) params.set("copyFrom", query.copyFrom);
  if (query.month) params.set("month", query.month);
  const search = params.toString();
  return `/admin/clients/${clientId}/programs/new${search ? `?${search}` : ""}`;
}

/** Where "Copy to <next month>" goes for one programme. */
export type CopyTarget =
  /** Next month is free: open the editor with a copy for it (nothing saved until Save). */
  | { kind: "free"; month: string; href: string }
  /** Next month is taken: no navigation, the panel offers these two instead. */
  | { kind: "taken"; month: string; openHref: string; freeMonth: string; freeHref: string };

/**
 * "Copy to <next month>" (the month after the current one, client's time
 * zone) for a programme of this client. Null for next month's own programme.
 */
export function copyToNextMonth<T extends MonthRow>(
  source: MonthRow,
  layout: ClientProgrammeLayout<T>,
  usedMonths: Iterable<string>,
  clientId: string,
): CopyTarget | null {
  const month = layout.nextMonth;
  if (source.month_start_date === month) return null;
  if (!layout.next) {
    return { kind: "free", month, href: newProgrammeHref(clientId, { copyFrom: source.id, month }) };
  }
  const freeMonth = nextFreeMonth(usedMonths, month);
  return {
    kind: "taken",
    month,
    openHref: editHref(clientId, layout.next.id),
    freeMonth,
    freeHref: newProgrammeHref(clientId, { copyFrom: source.id, month: freeMonth }),
  };
}

/**
 * The new-programme page's ?month=YYYY-MM-01: honoured only when it is the
 * first of a month, not before the current month (client's time zone) and
 * not taken. Anything else returns null and today's rule applies.
 */
export function requestedNewMonth(
  value: unknown,
  usedMonths: Iterable<string>,
  now = new Date(),
  timeZone?: string | null,
): string | null {
  const month = Array.isArray(value) ? value[0] : value;
  if (!isMonthStart(month)) return null;
  if (month < thisMonthISO(now, timeZone)) return null;
  if (new Set(usedMonths).has(month)) return null;
  return month;
}

/**
 * The latest review per programme, as the date it was sent (YYYY-MM-DD in
 * the client's time zone). Reviews come newest first; the order is not
 * relied on.
 */
export function reviewDates(
  reviews: readonly { program_id: string; created_at: string }[],
  timeZone?: string | null,
): Map<string, string> {
  const latest = new Map<string, number>();
  for (const review of reviews) {
    const at = Date.parse(review.created_at);
    if (!Number.isFinite(at)) continue;
    const seen = latest.get(review.program_id);
    if (seen === undefined || at > seen) latest.set(review.program_id, at);
  }
  return new Map([...latest].map(([id, at]) => [id, localToday(new Date(at), timeZone)]));
}

/** "December" / "Aralık": the month alone (no year), independent of the machine's time zone. */
export function monthName(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "tr" ? "tr-TR" : "en-GB", { month: "long", timeZone: "UTC" }).format(
    new Date(`${iso}T12:00:00Z`),
  );
}

/** "Deniz" from "Deniz Aydın"; the fallback when there is no name. */
export function firstNameOr(fullName: string | null | undefined, fallback: string): string {
  return fullName?.trim().split(/\s+/)[0] || fallback;
}
