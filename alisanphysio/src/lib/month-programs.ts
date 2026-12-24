/**
 * A month can have more than one program for the same client (migration 0026).
 * The newest one written is that month's program: the client's home, the
 * address /name/december-2026, the shelf and Alişan's pages all mean that one
 * by "December". The one before it keeps its records and says until when it
 * ran. Delete the newer one and the older one is December again.
 *
 * The only place for that rule. Pure; lib/month-programs-data reads the rows.
 */
import { monthShort, t, type Lang } from "@/lib/i18n";
import { localToday } from "@/lib/month";
import { dayAndMonth, monthName } from "@/lib/week";

export interface MonthProgram {
  id: string;
  /** "2026-12-01" */
  monthStart: string;
  /** When it was written (created_at). */
  createdAt: string;
  /** The days with exercises, or how many: with none there is nothing to train yet. */
  days: number | readonly unknown[];
}

const hasDays = (p: MonthProgram): boolean => (typeof p.days === "number" ? p.days : p.days.length) > 0;
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Oldest first: by month, then by when it was written. */
export const inOrder = (a: MonthProgram, b: MonthProgram): number =>
  cmp(a.monthStart, b.monthStart) || Date.parse(a.createdAt) - Date.parse(b.createdAt) || cmp(a.createdAt, b.createdAt) || cmp(a.id, b.id);

/** `b` was written after `a` for the same month, and is something to train with, or `a` isn't either. */
const takesOver = (b: MonthProgram, a: MonthProgram): boolean =>
  a.monthStart === b.monthStart && inOrder(a, b) < 0 && (hasDays(b) || !hasDays(a));

/** The program of a month. One without exercises never stands in for one that has them. */
export function programOfMonth<P extends MonthProgram>(programs: readonly P[], month: string): P | null {
  const written = programs.filter((p) => p.monthStart === month).sort(inOrder);
  return written.findLast(hasDays) ?? written.at(-1) ?? null;
}

/** What the client trains with on a day: that month's program, else the newest one before it. */
export function programInUse<P extends MonthProgram>(programs: readonly P[], today: string): P | null {
  return [...programs].sort(inOrder).findLast((p) => hasDays(p) && p.monthStart <= today) ?? null;
}

/** What a client opens: the program in use, or the first one that is written for later. */
export function programToOpen<P extends MonthProgram>(programs: readonly P[], today: string): P | null {
  const inUse = programInUse(programs, today);
  if (inUse) return inUse;
  const next = [...programs].sort(inOrder).find((p) => hasDays(p));
  return next ? programOfMonth(programs, next.monthStart) : null;
}

/** The day, where the client lives, a newer program of the same month took over; null = it is still that month's. */
export function replacedOn(programs: readonly MonthProgram[], program: MonthProgram, timeZone: string | null | undefined): string | null {
  const next = programs.filter((other) => takesOver(other, program)).sort(inOrder)[0];
  return next ? localToday(new Date(next.createdAt), timeZone) : null;
}

/** The older programs of its month that this one took over from. */
export const programsBefore = <P extends MonthProgram>(programs: readonly P[], program: P): P[] => programs.filter((other) => takesOver(program, other));

/**
 * The program a month's review is about. One review per month, asked for the
 * newest program; when an older one was reviewed already, that was the review.
 */
export function reviewProgram<P extends MonthProgram>(programs: readonly P[], month: string, reviewed: ReadonlySet<string>): P | null {
  return programs.filter((p) => p.monthStart === month && reviewed.has(p.id)).sort(inOrder).at(-1) ?? programOfMonth(programs, month);
}

// ---- Words -------------------------------------------------------------------

/** "Ocak'a", "Eylül'e": the ending follows the last vowel of the month. */
const TR_TO = ["a", "a", "a", "a", "a", "a", "a", "a", "e", "e", "a", "a"] as const;

/** "until 23 Dec" / "23 Aralık'a kadar". */
export function untilText(lang: Lang, day: string): string {
  const [, month, date] = day.split("-").map(Number);
  return t(lang, "program.until", {
    day: lang === "tr" ? `${dayAndMonth(lang, day)}'${TR_TO[month - 1]}` : `${date} ${monthShort(lang, day)}`,
  });
}

/** "December", or "December, until 23 Dec" when a newer one took over; the year when it is not `year`. */
export function programName(lang: Lang, monthStart: string, until: string | null, year: string = monthStart.slice(0, 4)): string {
  const own = monthStart.slice(0, 4);
  const month = own === year ? monthName(lang, monthStart) : `${monthName(lang, monthStart)} ${own}`;
  return until ? `${month}, ${untilText(lang, until)}` : month;
}

// ---- Saving into a month -------------------------------------------------------

/** The program that is there already when another one is saved for its month. */
export interface TakenMonth {
  id: string;
  month: string;
  /** Its private link works: it keeps showing this one. */
  shared: boolean;
}

/** The coach's answer: beside the program he was told about, or over it. */
export interface SaveOver {
  how: "second" | "replace";
  programId: string;
}

export type SaveTarget =
  /** Write into this program; null = a new one. */
  | { id: string | null }
  /** The month has this program: ask first (again, when it is another one than he was told about). */
  | { ask: string }
  /** The program to replace is not there any more. */
  | { gone: true };

/**
 * Where a save goes. `programs` are the client's programs of the chosen month.
 * A taken month is never written into without an answer about the program that
 * stands there now, so a second tap or an old page cannot add one by accident.
 */
export function saveTarget({
  id,
  month,
  programs,
  over,
}: {
  /** The program that is open in the editor; null = not saved yet. */
  id: string | null;
  month: string;
  programs: readonly MonthProgram[];
  over?: SaveOver | null;
}): SaveTarget {
  const current = programOfMonth(programs, month);
  // Its own month: an edit in place, also of an older one.
  if (!over) return id !== null && programs.some((p) => p.id === id) ? { id } : current ? { ask: current.id } : { id };
  if (!current) return over.how === "second" ? { id: null } : { gone: true };
  if (current.id !== over.programId) return { ask: current.id };
  return { id: over.how === "replace" ? current.id : null };
}
