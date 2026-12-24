/**
 * What the public site shows a signed-in client of their own program: the
 * strip under the header, the big button, the card in the menu. The server
 * says which program and which unfinished workout; the phone may know a newer
 * one (`runningNow`). Pure; lib/site-viewer reads the rows.
 */
import { dayOfWorkout } from "@/lib/client-training";
import type { Lang } from "@/lib/i18n";
import { MARKETING, marketingTemplate, marketingText } from "@/lib/marketing-content";
import { daysBetween, monthName, weekdayName } from "@/lib/week";
import { doneCount, hasTicks, isStale } from "@/lib/workout";
import { counts, workoutDays, type DaysByProgram } from "@/lib/workout-days";
import { readKept, type StoredWorkout } from "@/lib/workout-keep";

/** An unfinished workout, as far as one line about it needs. */
export interface SiteRunning {
  id: string;
  program: string;
  dayNumber: number;
  dayTitle: string;
  done: number;
  total: number;
  startedAt: number;
  changedAt: number;
  /** Something is ticked, and not left alone for 12 hours. */
  goesOn: boolean;
}

export interface SiteProgram {
  id: string;
  /** "2026-12-01" */
  monthStart: string;
  firstName: string | null;
  /** The days with exercises, of every program: a workout can be left in an older one. */
  days: DaysByProgram;
  /** The last workout's day and today, where the client lives. */
  lastTrained: string | null;
  today: string;
  running: SiteRunning | null;
}

/** One kept workout, of the phone or of the account; null when it can't be read. */
export function runningFrom(program: string, { dayNumber, raw }: StoredWorkout, now: number): SiteRunning | null {
  const kept = readKept(raw);
  if (!kept?.session.id) return null;
  const { session, day } = kept;
  return {
    id: kept.session.id,
    program,
    dayNumber,
    dayTitle: day.title,
    ...doneCount(session, day.asks),
    startedAt: session.startedAt ?? now,
    changedAt: session.changedAt ?? 0,
    goesOn: hasTicks(session) && !isStale(session, now),
  };
}

/** The unfinished workout to carry on with: of the same one the later state, of several the last one touched. */
export function runningNow(known: readonly (SiteRunning | null)[], finished: ReadonlySet<string>, programs: DaysByProgram): SiteRunning | null {
  const newest = new Map<string, SiteRunning>();
  for (const one of known) {
    // One for the daily routine is not a workout to carry on with.
    if (!one || finished.has(one.id) || !(one.program in programs) || !counts(one, programs)) continue;
    const other = newest.get(one.id);
    if (!other || other.changedAt < one.changedAt) newest.set(one.id, one);
  }
  return [...newest.values()].filter((one) => one.goesOn).sort((a, b) => b.changedAt - a.changedAt)[0] ?? null;
}

export interface SiteProgramWords {
  /** "Hi Berka, your December program is ready", or "Upper body, 12 of 23 done". */
  title: string;
  /** "3 days, last trained on Tuesday", or "Started 29 min ago". */
  line: string;
  /** How far the unfinished workout is, 0 to 1; null without one. */
  part: number | null;
  /** "Open", "Carry on". */
  action: string;
  /** The big button. */
  button: string;
  /** "Your December program". */
  yours: string;
  href: string;
}

/** A title Alişan wrote, inside an English sentence: "Carry on with upper body", but "with HIIT" and "with Monday". */
const inSentence = (title: string): string =>
  /^\p{Lu}\p{Ll}/u.test(title) && !/^(mon|tues|wednes|thurs|fri|satur|sun)day\b/i.test(title) ? title.charAt(0).toLowerCase() + title.slice(1) : title;

export function programWords(lang: Lang, program: SiteProgram, now: number): SiteProgramWords {
  const copy = MARKETING.program;
  const say = (words: Readonly<Record<Lang, string>>, values: Record<string, string | number> = {}) => marketingTemplate(marketingText(lang, words), values);
  const month = monthName(lang, program.monthStart);
  const yours = say(copy.yours, { month });
  const { running } = program;
  if (running) {
    const titles = workoutDays(program.days[running.program] ?? []).map((day) => day.title);
    const day = dayOfWorkout(running, titles);
    const name = (day === null ? "" : titles[day]) || running.dayTitle;
    const minutes = Math.max(0, Math.floor((now - running.startedAt) / 60_000));
    return {
      title: say(copy.half, { day: name, n: running.done, total: running.total }),
      line: minutes < 1 ? say(copy.startedNow) : minutes < 60 ? say(copy.started, { n: minutes }) : say(copy.startedHours, { n: Math.floor(minutes / 60) }),
      part: running.total ? running.done / running.total : 0,
      action: say(copy.carryOn),
      button: say(copy.carryOnWith, { day: lang === "en" ? inSentence(name) : name }),
      yours,
      href: `/dashboard/${running.program}${day === null ? "" : `?day=${day + 1}`}`,
    };
  }
  const count = workoutDays(program.days[program.id] ?? []).length;
  const ago = program.lastTrained ? daysBetween(program.lastTrained, program.today) : null;
  const last =
    ago === null || ago > 6
      ? null
      : ago <= 0
        ? say(copy.lastToday)
        : ago === 1
          ? say(copy.lastYesterday)
          : say(copy.last, { day: lang === "tr" ? weekdayName(lang, program.lastTrained!).toLocaleLowerCase("tr") : weekdayName(lang, program.lastTrained!) });
  return {
    title: program.firstName ? say(copy.hi, { name: program.firstName, month }) : say(copy.ready, { month }),
    line: [count > 0 && say(count === 1 ? copy.day : copy.days, { n: count }), last].filter(Boolean).join(", "),
    part: null,
    action: say(copy.open),
    button: say(copy.openMonth, { month }),
    yours,
    href: "/dashboard",
  };
}
