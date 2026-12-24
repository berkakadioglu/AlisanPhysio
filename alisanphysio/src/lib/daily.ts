/**
 * The daily routine: what it is made of, and what a client ticked of it on each
 * of their own calendar days. It starts empty every day and never counts as a
 * workout (lib/workout-days). Pure: the caller says which day it is. The phone
 * keeps the days first (components/daily/use-daily), the account has the same
 * (daily_checks, migration 0028); of two states of a day the later change wins.
 */
import { exerciseKey } from "@/lib/exercise-key";
import { t, type Lang } from "@/lib/i18n";
import { addDays, dayAndMonth, daysBetween, monthName, weekOf, weekdayName } from "@/lib/week";
import { exerciseAsk } from "@/lib/workout";

/** An exercise as far as this needs it. */
export interface RoutineExercise {
  sets: number | null;
  reps: string | null;
  instructions: string | null;
  /** It has a video, or another link to look at. */
  video: boolean;
}

/** One exercise with nothing but a text: Alişan wrote the whole routine down in one piece. */
export const isWritten = (exercises: readonly RoutineExercise[]): boolean => {
  const [only, second] = exercises;
  return only !== undefined && second === undefined && !only.video && (only.sets ?? 1) <= 1 && !only.reps?.trim() && Boolean(only.instructions?.trim());
};

interface Named {
  name: string;
  libraryId: string | null;
}

/** What is ticked, by exercise and never by place or id. The same exercise a second time has a key of its own. */
export function routineKeys(exercises: readonly Named[]): string[] {
  const seen = new Map<string, number>();
  return exercises.map(({ libraryId, name }) => {
    const key = exerciseKey(libraryId, name);
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n === 1 ? key : `${key}#${n}`;
  });
}

const SECONDS_PER_REP = 3;
/** Getting into place for an exercise. */
const SECONDS_BETWEEN = 15;

/** About how long it takes, from sets, reps and seconds; null when one of them does not say. */
export function routineMinutes(exercises: readonly { name: string; sets: number | null; reps: string | null; instructions: string | null; off?: boolean }[]): number | null {
  let seconds = 0;
  for (const exercise of exercises) {
    if (exercise.off) continue;
    const { dose, sets } = exerciseAsk(exercise);
    if (dose.kind === "free") return null;
    const long = (unit: "sec" | "min") => (unit === "min" ? 60 : 1);
    const middle = (dose.low + dose.high) / 2;
    const [low, high] = dose.kind === "reps_hold" ? dose.hold.split("-").map(Number) : [0, 0];
    const hold = dose.kind === "reps_hold" ? ((low + (high ?? low)) / 2) * long(dose.holdUnit) : 0;
    const once = dose.kind === "time" ? middle * long(dose.unit) : middle * (SECONDS_PER_REP + hold);
    seconds += SECONDS_BETWEEN + sets * once * (dose.side ? 2 : 1);
  }
  return seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : null;
}

// ---------------------------------------------------------------------------
// The ticks of one day

export interface DailyCheck {
  /** The client's own calendar day, "2026-12-24". */
  day: string;
  program: string;
  /** The keys that are done. */
  done: string[];
  /** How many there were to do. */
  total: number;
  all: boolean;
  /** The phone's time of the change. */
  at: number;
}

/** So many days stay on the phone: the week is what it shows. */
export const DAYS_KEPT = 40;

/** Two lists of days as one, the later change of each day; newest day first. */
export function mergeChecks(a: readonly DailyCheck[], b: readonly DailyCheck[]): DailyCheck[] {
  const days = new Map<string, DailyCheck>();
  for (const check of [...a, ...b]) {
    const other = days.get(check.day);
    if (!other || check.at > other.at) days.set(check.day, check);
  }
  return [...days.values()].sort((x, y) => (x.day < y.day ? 1 : -1)).slice(0, DAYS_KEPT);
}

/** The exercises as they ask today: `off` = nothing to do (skipped by Alişan, or left out because it hurts). */
export interface RoutineToday {
  keys: readonly string[];
  off: readonly boolean[];
}

export interface DailyState {
  /** By place. */
  ticked: boolean[];
  /** Of those that are asked for. */
  done: number;
  total: number;
  all: boolean;
}

/** What a day looks like with the routine as it is now. */
export function dailyState({ keys, off }: RoutineToday, check: Pick<DailyCheck, "done"> | null | undefined): DailyState {
  const marked = new Set(check?.done ?? []);
  const ticked = keys.map((key) => marked.has(key));
  const asked = keys.map((_, i) => i).filter((i) => !off[i]);
  const done = asked.filter((i) => ticked[i]).length;
  return { ticked, done, total: asked.length, all: asked.length > 0 && done === asked.length };
}

/** The routine with these places ticked, as a day keeps it. Later than what it was, whatever the clock says. */
export function dailyCheck(
  { keys, off }: RoutineToday,
  ticked: readonly boolean[],
  { day, program, now, before }: { day: string; program: string; now: number; before?: Pick<DailyCheck, "at"> | null },
): DailyCheck {
  const done = keys.filter((_, i) => ticked[i]);
  const { all, total } = dailyState({ keys, off }, { done });
  return { day, program, done, total: Math.max(1, total), all, at: Math.max(now, (before?.at ?? 0) + 1) };
}

/** One tap for all of it: done, or everything taken back. */
export const tapAll = (routine: RoutineToday, state: DailyState): boolean[] => routine.keys.map((_, i) => !state.all && !routine.off[i]);

export const tapOne = (state: DailyState, at: number): boolean[] => state.ticked.map((on, i) => (i === at ? !on : on));

/** On how many days of today's week it was done. */
export function daysThisWeek(checks: readonly DailyCheck[], today: string): number {
  const week = new Set(weekOf(today));
  return checks.filter((check) => check.all && week.has(check.day)).length;
}

/** "Done on 4 days this week"; null before the first. */
export const weekText = (lang: Lang, days: number): string | null =>
  days === 0 ? null : days === 1 ? t(lang, "daily.weekOne") : t(lang, "daily.week", { n: days });

/** What stands under "Daily routine": "7 exercises, about 8 min", "3 / 7", "Written by Alişan", "Done on 4 days this week". */
export function routineLine(lang: Lang, state: DailyState, { written, minutes, week }: { written: boolean; minutes: number | null; week: number }): string {
  if (state.all) return weekText(lang, week) ?? t(lang, "daily.done");
  if (state.done > 0) return `${state.done} / ${state.total}`;
  if (written) return t(lang, "daily.written");
  const exercises = t(lang, state.total === 1 ? "daily.exercise" : "daily.exercises", { n: state.total });
  return minutes === null ? exercises : t(lang, "daily.about", { exercises, n: minutes });
}

/** Alişan's row: "Done on 12 days in December, last today", "Not done yet in December". */
export function monthText(lang: Lang, checks: readonly Pick<DailyCheck, "day" | "all">[], month: string, today: string): string {
  const days = checks.filter((check) => check.all && check.day.slice(0, 7) === month.slice(0, 7)).map((check) => check.day).sort();
  const name = monthName(lang, month);
  const last = days.at(-1);
  if (!last) return t(lang, "daily.monthNone", { month: name });
  const ago = daysBetween(last, today);
  const when =
    ago <= 0 ? t(lang, "daily.today") : ago === 1 ? t(lang, "daily.yesterday") : last > addDays(today, -7) ? t(lang, "daily.onWeekday", { day: weekdayName(lang, last) }) : t(lang, "daily.onDate", { day: dayAndMonth(lang, last) });
  return t(lang, days.length === 1 ? "daily.monthOne" : "daily.month", { n: days.length, month: name, when });
}

// ---------------------------------------------------------------------------
// As it is written down

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** One stored day; null when it is broken. */
export function asCheck(v: unknown): DailyCheck | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const { day, program, done, total, all, at } = v as Record<string, unknown>;
  if (typeof day !== "string" || !DAY.test(day) || typeof program !== "string") return null;
  if (!Array.isArray(done) || !done.every((key): key is string => typeof key === "string")) return null;
  if (!isCount(total) || total < 1 || typeof all !== "boolean" || typeof at !== "number" || !Number.isFinite(at)) return null;
  return { day, program, done: [...done], total, all, at };
}

/** The phone's list. Broken data gives [], broken days are left out. Never throws. */
export function parseChecks(raw: string | null | undefined): DailyCheck[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(parsed) ? mergeChecks(parsed.map(asCheck).filter((c): c is DailyCheck => c !== null), []) : [];
  } catch {
    return [];
  }
}

export interface DailyRow {
  local_date: string;
  program_id: string | null;
  done: unknown;
  total: number;
  all_done: boolean;
  changed_at: string;
}

export const DAILY_COLUMNS = "local_date, program_id, done, total, all_done, changed_at";

export const checkOfRow = (row: DailyRow): DailyCheck | null =>
  asCheck({ day: row.local_date, program: row.program_id ?? "", done: row.done, total: row.total, all: row.all_done, at: Date.parse(row.changed_at) });
