/**
 * Alişan's home: a shelf for one month. Clients whose program is not written
 * yet stand on top, the written ones on "Ready" below, everybody else under
 * "Other clients", so nobody is ever missing. Pure; lib/shelf-data reads it.
 */
import { daysCount, monthShort, t, type Lang } from "@/lib/i18n";
import { addMonths, defaultNewMonth, isMonthStart, nextMonthISO, thisMonthISO } from "@/lib/month";
import { inOrder, programOfMonth } from "@/lib/month-programs";
import { initialsOf } from "@/lib/program-home";
import type { Role } from "@/lib/types";
import { addDays, daysBetween, monthName } from "@/lib/week";

export interface ShelfPerson {
  id: string;
  /** The full name, or the email of somebody without one. */
  name: string;
  role: Role;
  /** The calendar day the account was made. */
  createdOn: string;
}

export interface ShelfProgram {
  id: string;
  clientId: string;
  monthStart: string;
  createdAt: string;
  /** Days with at least one exercise, the daily routine too: is there anything to do at all. */
  days: number;
  /** The ones that are workouts: what is said. */
  workouts?: number;
}

export interface Cover {
  id: string;
  name: string;
  initials: string;
  /** A still of the client's newest program; null draws the initials. */
  picture: string | null;
  /** The program of the month shown; null = not written. */
  programId: string | null;
  days: number | null;
  /** The newest program before that month. */
  before: { month: string; days: number } | null;
}

export interface Shelf {
  /** The month is over: nothing to write any more. */
  past: boolean;
  todo: Cover[];
  ready: Cover[];
  /** Ids, in the same order. */
  others: string[];
}

/** From this day of the month on, the next month is what he works on. */
const NEXT_MONTH_FROM = 20;
/** A new client stands on the shelf this long without a program. */
const NEW_DAYS = 45;
export const QUIET_DAYS = 14;

const monthOf = (day: string): string => `${day.slice(0, 7)}-01`;

/** Two months back, this one, the next one. */
export const shelfMonths = (today: string): string[] => [-2, -1, 0, 1].map((n) => addMonths(monthOf(today), n));

/** "2027-01" (or the full first day) from an address; null when it is not a month. */
export function monthParam(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const month = /^\d{4}-\d{2}$/.test(value) ? `${value}-01` : value;
  return isMonthStart(month) ? month : null;
}
export const monthValue = (month: string): string => month.slice(0, 7);

/** Clients who had a program in the two months before, are new, or have one for this month. */
function belongs(person: ShelfPerson, mine: readonly ShelfProgram[], month: string, today: string): boolean {
  if (person.role !== "client") return false;
  const oldest = addMonths(month, -2);
  if (mine.some((p) => p.monthStart >= oldest && p.monthStart <= month)) return true;
  // For a past month: new at that time.
  const last = addDays(nextMonthISO(month), -1);
  const day = last < today ? last : today;
  const age = daysBetween(person.createdOn, day);
  return age >= 0 && age <= NEW_DAYS;
}

function byClient(programs: readonly ShelfProgram[]): Map<string, ShelfProgram[]> {
  const out = new Map<string, ShelfProgram[]>();
  for (const program of programs) out.set(program.clientId, [...(out.get(program.clientId) ?? []), program]);
  return out;
}

/** The month Alişan writes for now: the next one from the 20th on. */
export function writingMonth(today: string): string {
  const current = monthOf(today);
  return Number(today.slice(8)) < NEXT_MONTH_FROM ? current : nextMonthISO(current);
}

/** The month that opens: the one in the address, or next month from the 20th on while somebody still needs it. */
export function openMonth({
  people,
  programs,
  today,
  asked,
}: {
  people: readonly ShelfPerson[];
  programs: readonly ShelfProgram[];
  today: string;
  asked: string | null;
}): string {
  if (asked && shelfMonths(today).includes(asked)) return asked;
  const current = monthOf(today);
  const next = writingMonth(today);
  if (next === current) return current;
  const mine = byClient(programs);
  const needed = people.some((person) => {
    const own = mine.get(person.id) ?? [];
    return belongs(person, own, next, today) && !own.some((p) => p.monthStart === next);
  });
  return needed ? next : current;
}

export function buildShelf({
  people,
  programs,
  pictures,
  month,
  today,
  lang = "en",
}: {
  people: readonly ShelfPerson[];
  programs: readonly ShelfProgram[];
  /** Per client. */
  pictures: ReadonlyMap<string, string | null>;
  month: string;
  today: string;
  lang?: Lang;
}): Shelf {
  const mine = byClient(programs);
  const shelf: Shelf = { past: month < monthOf(today), todo: [], ready: [], others: [] };
  const names = new Intl.Collator(lang, { sensitivity: "base", numeric: true });
  for (const person of [...people].sort((a, b) => names.compare(a.name, b.name))) {
    const own = mine.get(person.id) ?? [];
    if (!belongs(person, own, month, today)) {
      shelf.others.push(person.id);
      continue;
    }
    const written = programOfMonth(own, month);
    const before = newestOf(own.filter((p) => p.monthStart < month));
    (written ? shelf.ready : shelf.todo).push({
      id: person.id,
      name: person.name,
      initials: initialsOf(person.name, lang),
      picture: pictures.get(person.id) ?? null,
      programId: written?.id ?? null,
      days: written ? (written.workouts ?? written.days) : null,
      before: before ? { month: before.monthStart, days: before.workouts ?? before.days } : null,
    });
  }
  return shelf;
}

/** The program of the last month that has one. */
function newestOf(own: readonly ShelfProgram[]): ShelfProgram | null {
  const last = [...own].sort(inOrder).at(-1);
  return last ? programOfMonth(own, last.monthStart) : null;
}

/** The program a client's picture comes from. */
export function newestPrograms(programs: readonly ShelfProgram[]): ShelfProgram[] {
  return [...byClient(programs).values()].flatMap((own) => newestOf(own) ?? []);
}

/** The small line on a cover: "3 days", "3 days in Dec", "New". */
export function coverText(
  lang: Lang,
  cover: Pick<Cover, "days" | "before">,
  { hero, past }: { month?: string; hero: boolean; past: boolean },
): string {
  if (cover.days !== null) return daysCount(lang, cover.days);
  if (past) return t(lang, "shelf.noProgram");
  if (!cover.before) return t(lang, "shelf.new");
  const { month, days } = cover.before;
  return hero
    ? t(lang, "shelf.hadDays", { days: daysCount(lang, days), month: monthName(lang, month) })
    : t(lang, "shelf.daysIn", { days: daysCount(lang, days), month: monthShort(lang, month) });
}

/** Under the month's name: "7 to write", "Everyone has January." */
export function shelfLine(
  lang: Lang,
  { month, past, todo, ready }: { month: string; past: boolean; todo: readonly unknown[]; ready: readonly unknown[] },
): string {
  if (todo.length + ready.length === 0) return "";
  if (!past) {
    return todo.length ? t(lang, "shelf.toWrite", { n: todo.length }) : t(lang, "shelf.everyone", { month: monthName(lang, month) });
  }
  if (todo.length === 0) return t(lang, "shelf.everyoneHad");
  return ready.length ? t(lang, "shelf.had", { n: ready.length }) : t(lang, "shelf.nobodyHad");
}

/**
 * Clients who went quiet: they trained at least once, have a program this
 * month, and nothing came for 14 days. Without a recorded workout nobody knows,
 * so nothing is said.
 */
export function quietClients({
  people,
  programs,
  last,
  today,
}: {
  people: readonly ShelfPerson[];
  programs: readonly ShelfProgram[];
  /** The day of each client's newest workout. */
  last: ReadonlyMap<string, string>;
  today: string;
}): { id: string; name: string; days: number }[] {
  const month = monthOf(today);
  const active = new Set(programs.filter((p) => p.monthStart === month).map((p) => p.clientId));
  return people
    .flatMap((person) => {
      const day = last.get(person.id);
      if (person.role !== "client" || !day || !active.has(person.id)) return [];
      return [{ id: person.id, name: person.name, days: daysBetween(day, today) }];
    })
    .filter((c) => c.days >= QUIET_DAYS)
    .sort((a, b) => b.days - a.days);
}

/**
 * The month a new program is for: the one "Write" was tapped in, as long as it
 * is still free; else a copy is for the month after its source and anything
 * else for the first free month.
 */
export function newProgramMonth({
  asked,
  used,
  copyOf,
  now = new Date(),
  timeZone,
}: {
  asked: string | null;
  used: string[];
  /** The month of the program it is copied from. */
  copyOf: string | null;
  now?: Date;
  timeZone?: string | null;
}): string {
  if (asked && !used.includes(asked)) return asked;
  return copyOf ? nextMonthISO(copyOf) : defaultNewMonth(used, now, timeZone);
}

/** The free month "Copy to ..." aims at: after the source, never a month that is over. */
export function copyMonth(source: string, used: string[], now = new Date(), timeZone?: string | null): string {
  const current = thisMonthISO(now, timeZone);
  let month = nextMonthISO(source);
  if (month < current) month = current;
  while (used.includes(month)) month = nextMonthISO(month);
  return month;
}

/** "New programme" for a client; `month` null = the page finds the first free one. */
export function newProgramHref(
  clientId: string,
  month: string | null,
  /** `second`: the month has a program, and this one is written beside it. */
  from: { copyFrom?: string; days?: string; second?: boolean } = {},
): string {
  const query = [
    from.copyFrom ? `copyFrom=${from.copyFrom}` : null,
    from.days ? `days=${from.days}` : null,
    month ? `month=${monthValue(month)}` : null,
    from.second ? "second=1" : null,
  ].filter(Boolean);
  return `/admin/clients/${clientId}/programs/new${query.length ? `?${query.join("&")}` : ""}`;
}

/** The catalogue, choosing for a client, and the page that copies one of its programs. */
export const catalogueHref = (clientId: string | null, month: string | null): string =>
  `/admin/programs${clientId ? `?client=${clientId}${month ? `&month=${monthValue(month)}` : ""}` : ""}`;
export const assignHref = (programId: string, clientId: string | null, month: string | null): string =>
  `/admin/programs/${programId}/assign${clientId ? `?client=${clientId}${month ? `&month=${monthValue(month)}` : ""}` : ""}`;

// ---- A written program lands on "Ready" ------------------------------------

/** Where the covers stood when the shelf was last open. Ids and places only. */
export interface Seen {
  month: string;
  /** The page was this wide; at another width the places mean nothing. */
  width: number;
  /** Not written then: left, top, width, height on the page. */
  covers: Record<string, [number, number, number, number]>;
}

export function parseSeen(raw: string | null): Seen | null {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<Seen> | null;
    if (!v || !isMonthStart(v.month) || typeof v.width !== "number" || !v.covers || typeof v.covers !== "object") return null;
    const fine = Object.values(v.covers).every((c) => Array.isArray(c) && c.length === 4 && c.every((n) => Number.isFinite(n)));
    return fine ? (v as Seen) : null;
  } catch {
    return null;
  }
}

/** Written since then. */
export const landedIds = (seen: Seen | null, month: string, ready: readonly string[]): string[] =>
  seen?.month === month ? ready.filter((id) => id in seen.covers) : [];
