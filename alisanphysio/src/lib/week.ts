/**
 * The training week (Monday to Sunday) and how a finished workout's day and
 * time read: "Last done Thursday, 46 min". Pure: local days are plain
 * "YYYY-MM-DD" strings, so the phone's log and the server's records count the
 * same way. Never a streak, a percentage or a score.
 */
import { t, type Lang } from "@/lib/i18n";
import { daysInMonth } from "@/lib/month";

const DAY_MS = 86_400_000;
/** Deterministic month names, so a server render and Safari never disagree. */
const MONTHS: Record<Lang, readonly string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  tr: ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"],
};
/** Monday first. */
const WEEKDAYS: Record<Lang, readonly string[]> = {
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  tr: ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"],
};
const LETTERS: Record<Lang, readonly string[]> = {
  en: ["M", "T", "W", "T", "F", "S", "S"],
  tr: ["P", "S", "Ç", "P", "C", "C", "P"],
};

/** The device's local day of a timestamp, "YYYY-MM-DD". */
export function localDay(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const utc = (day: string): number => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Calendar days from `earlier` to `later` (0 = the same day). */
export const daysBetween = (earlier: string, later: string): number => Math.round((utc(later) - utc(earlier)) / DAY_MS);

export const addDays = (day: string, count: number): string => new Date(utc(day) + count * DAY_MS).toISOString().slice(0, 10);

/** 0 = Monday … 6 = Sunday. */
export const weekdayIndex = (day: string): number => (new Date(utc(day)).getUTCDay() + 6) % 7;

export const weekdayName = (lang: Lang, day: string): string => WEEKDAYS[lang][weekdayIndex(day)];

/** The seven days of `today`'s week, Monday first. */
export function weekOf(today: string): string[] {
  const monday = addDays(today, -weekdayIndex(today));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export interface WeekDot {
  day: string;
  letter: string;
  name: string;
  trained: boolean;
  today: boolean;
}

/** `workoutDays`: one local day per finished workout (two workouts on one day count twice). */
export function trainingWeek(lang: Lang, workoutDays: readonly string[], today: string): { dots: WeekDot[]; workouts: number } {
  const days = weekOf(today);
  const trained = new Set(workoutDays);
  return {
    dots: days.map((day, i) => ({
      day,
      letter: LETTERS[lang][i],
      name: WEEKDAYS[lang][i],
      trained: trained.has(day),
      today: day === today,
    })),
    workouts: workoutDays.filter((day) => day >= days[0] && day <= days[6]).length,
  };
}

export interface GridDay {
  day: string;
  date: number;
  state: "trained" | "opened" | null;
  today: boolean;
}

/** A month as a grid of weeks, Monday first; `blanks` are the places before the first. */
export function monthGrid(
  lang: Lang,
  month: string,
  { trained, opened, today }: { trained: readonly string[]; opened: readonly string[]; today: string },
): { letters: readonly string[]; blanks: number; days: GridDay[] } {
  const done = new Set(trained);
  const seen = new Set(opened);
  return {
    letters: LETTERS[lang],
    blanks: weekdayIndex(month),
    days: Array.from({ length: daysInMonth(month) }, (_, i) => {
      const day = addDays(month, i);
      return { day, date: i + 1, state: done.has(day) ? "trained" : seen.has(day) ? "opened" : null, today: day === today };
    }),
  };
}

/** "28 November" / "28 Kasım". */
export function dayAndMonth(lang: Lang, day: string): string {
  const [, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[lang][month - 1]}`;
}

/** "December" / "Aralık" of a month start ("2026-12-01"). */
export const monthName = (lang: Lang, monthStart: string): string => MONTHS[lang][Number(monthStart.slice(5, 7)) - 1];

/** "2 workouts this week", "Nothing yet this week". */
export function weekCountText(lang: Lang, workouts: number): string {
  if (workouts === 0) return t(lang, "week.none");
  return workouts === 1 ? t(lang, "week.one") : t(lang, "week.many", { n: workouts });
}

/** "47 min", "1 h 5 min"; whole minutes, at least one. */
export function durationText(lang: Lang, seconds: number): string {
  const total = Math.max(1, Math.round(seconds / 60));
  if (total < 60) return t(lang, "time.min", { n: total });
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? t(lang, "time.hourMin", { h, m }) : t(lang, "time.hour", { h });
}

/** "Not done yet", "Done today, 47 min", "Last done Thursday, 46 min", "Last done 28 November". */
export function lastDoneText(lang: Lang, last: { day: string; seconds: number | null } | null, today: string): string {
  if (!last) return t(lang, "days.notDone");
  const time = last.seconds !== null ? durationText(lang, last.seconds) : null;
  const ago = daysBetween(last.day, today);
  if (ago <= 0) return time ? t(lang, "days.doneTodayTime", { time }) : t(lang, "days.doneToday");
  const when = ago === 1 ? t(lang, "days.yesterday") : ago < 7 ? weekdayName(lang, last.day) : dayAndMonth(lang, last.day);
  return time ? t(lang, "days.lastDoneTime", { when, time }) : t(lang, "days.lastDone", { when });
}
