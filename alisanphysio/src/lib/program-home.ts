/**
 * What the client's home shows: which month, which lines stand in the chat
 * with Alişan and in which order. Pure; the server builds it in the client's
 * time zone (lib/program-home-data) and the page only draws it.
 */
import { type Adjustment } from "@/lib/adjustments";
import { t, type Lang } from "@/lib/i18n";
import { inOrder, programOfMonth } from "@/lib/month-programs";
import type { PainReport } from "@/lib/pain";
import { isRichTextEmpty } from "@/lib/rich-text";
import { zonedDateTimeParts } from "@/lib/scheduling";
import { titleIsMonth } from "@/lib/program-detail";
import { dayAndMonth, monthName } from "@/lib/week";

export interface ProgramSummary {
  id: string;
  /** "2026-12-01" */
  monthStart: string;
  title: string;
  notes: string | null;
  createdAt: string;
  /** The days that have exercises, in order; the daily routine is the last. */
  days: { title: string; picture: string | null; daily?: boolean }[];
}

export interface HomePick {
  /** The program the home shows; null = nothing was written yet. */
  home: ProgramSummary | null;
  /** This month, when it has no program and the home shows an older one. */
  missingMonth: string | null;
  /** The next month that is written already. */
  next: ProgramSummary | null;
  /** What came before the home's: earlier months, and the one it took over from in the same month. Newest first. */
  earlier: ProgramSummary[];
}

/** A program Alişan only just created has nothing to show yet. */
const isWritten = (p: ProgramSummary) => p.days.length > 0 || !isRichTextEmpty(p.notes);

export function pickHome(programs: readonly ProgramSummary[], thisMonth: string): HomePick {
  const written = programs.filter(isWritten).sort(inOrder);
  const current = programOfMonth(written, thisMonth);
  // One program for each month, however many were written for it.
  const months = [...new Set(written.map((p) => p.monthStart))].map((month) => programOfMonth(written, month)!);
  const past = months.filter((p) => p.monthStart < thisMonth);
  const upcoming = months.filter((p) => p.monthStart > thisMonth);
  const home = current ?? past.at(-1) ?? upcoming[0] ?? null;
  return {
    home,
    missingMonth: !current && past.length > 0 ? thisMonth : null,
    next: upcoming.find((p) => p !== home) ?? null,
    earlier: written.filter((p) => home !== null && inOrder(p, home) < 0).reverse(),
  };
}

/** A notice Alişan wrote to the client by hand. */
export interface CoachMessage {
  id: string;
  title: string;
  body: string | null;
  read: boolean;
  createdAt: string;
}

export type ReviewState = "due" | "sent" | null;

export type ChatItem =
  | { kind: "day"; key: string; label: string }
  | { kind: "note"; key: string; title: string | null; notes: string | null; time: string }
  | { kind: "message"; key: string; id: string; title: string; body: string | null; time: string; unread: boolean }
  /** The client's own line: "Cat-Cow hurts, a little". */
  | { kind: "pain"; key: string; report: PainReport; time: string }
  /** Alişan about one exercise: his answer to a report, a skip, a change. */
  | { kind: "about"; key: string; exercise: string; text: string; time: string }
  | { kind: "line"; key: string; text: string; action: { label: string; href: string } | null };

export interface ChatInput {
  lang: Lang;
  /** The route root: "/dashboard", or the staff preview's. */
  base: string;
  program: ProgramSummary | null;
  pick: HomePick;
  /** The older programs of the open one's month: it took over from them. */
  before?: readonly ProgramSummary[];
  messages: readonly CoachMessage[];
  pain?: readonly PainReport[];
  /** What is skipped or changed in this program now. */
  adjustments?: readonly Adjustment[];
  /** The client's first name, for the usual sentence. */
  firstName?: string | null;
  review: ReviewState;
  /** The program the month's review is about: an older one of the same month keeps its own. */
  reviewed?: string | null;
  /** The staff preview: the client's own pages (the review) are not linked. */
  readOnly: boolean;
  now: Date;
  timeZone: string;
}

/** "28 November", with the year when it is another one. */
function dayLabel(lang: Lang, day: string, today: string): string {
  if (day === today) return t(lang, "home.today");
  const label = dayAndMonth(lang, day);
  return day.slice(0, 4) === today.slice(0, 4) ? label : `${label} ${day.slice(0, 4)}`;
}

/** What a skip or change tells the client: Alişan's own words, or the usual sentence. */
export function adjustmentText(lang: Lang, a: Adjustment, firstName: string | null): string {
  if (a.message) return a.message;
  const text =
    a.kind === "skip"
      ? t(lang, "adjust.skipMessage", { exercise: a.name })
      : t(lang, "adjust.changeMessage", { exercise: a.replacement?.name ?? "", old: a.name });
  return firstName ? t(lang, "adjust.hi", { name: firstName, text }) : text.charAt(0).toLocaleUpperCase(lang) + text.slice(1);
}

/** Everything above the day cards; the last question depends on the phone's records. */
export function buildChat({
  lang,
  base,
  program,
  pick,
  before = [],
  messages,
  pain = [],
  adjustments = [],
  firstName = null,
  review,
  reviewed = null,
  readOnly,
  now,
  timeZone,
}: ChatInput): ChatItem[] {
  const today = zonedDateTimeParts(now, timeZone).date;
  const isHome = program?.id === pick.home?.id;
  const month = program?.monthStart.slice(0, 7);
  const items: ChatItem[] = [];
  let lastDay: string | null = null;
  const chip = (day: string) => {
    if (day === lastDay) return;
    lastDay = day;
    items.push({ kind: "day", key: `day-${items.length}`, label: dayLabel(lang, day, today) });
  };

  // Everything that has a moment, in the order it was said.
  const said: { ms: number; date: string; item: ChatItem }[] = [];
  const say = (when: string | number, item: (time: string) => ChatItem, shown: (date: string) => boolean = () => true) => {
    const at = zonedDateTimeParts(new Date(when), timeZone);
    if (shown(at.date)) said.push({ ms: new Date(when).getTime(), date: at.date, item: item(at.time) });
  };
  if (program) {
    const title = titleIsMonth(program.title, program.monthStart) ? null : program.title.trim() || null;
    if (title || !isRichTextEmpty(program.notes)) {
      const note = (time: string): ChatItem => ({ kind: "note", key: "note", title, notes: program.notes, time });
      if (before.length > 0) {
        // Written in the middle of a month: what was said before it stands above it.
        say(program.createdAt, note);
      } else {
        const written = zonedDateTimeParts(program.createdAt, timeZone);
        chip(written.date);
        items.push(note(written.time));
      }
    }
  }
  const inMonth = (date: string) => (isHome ? !program || date >= program.monthStart : date.slice(0, 7) === month);

  for (const m of messages) {
    say(
      m.createdAt,
      (time) => ({ kind: "message", key: `message-${m.id}`, id: m.id, title: m.title, body: m.body, time, unread: !m.read }),
      (date) => inMonth(date) || (isHome && !m.read),
    );
  }
  for (const report of pain) {
    if (!program) continue;
    const own = report.program === program.id;
    if (own) say(report.at, (time) => ({ kind: "pain", key: `pain-${report.id}`, report, time }));
    const answer = report.answer;
    // A report stays with its program. His answer is shown here too when it came after this program took over: nobody looks for it in the old one.
    const late = isHome && report.answeredAt !== null && report.answeredAt >= Date.parse(program.createdAt) && before.some((p) => p.id === report.program);
    if (answer && report.answeredAt !== null && (own || late)) {
      say(report.answeredAt, (time) => ({ kind: "about", key: `answer-${report.id}`, exercise: report.name, text: answer, time }));
    }
  }
  for (const a of adjustments) {
    say(a.createdAt, (time) => ({ kind: "about", key: `adjust-${a.id}`, exercise: a.name, text: adjustmentText(lang, a, firstName), time }));
  }
  for (const { date, item } of said.sort((a, b) => a.ms - b.ms)) {
    chip(date);
    items.push(item);
  }

  if (isHome) chip(today);
  const line = (key: string, text: string, action: { label: string; href: string } | null = null) =>
    items.push({ kind: "line", key, text, action });

  if (program && isHome && pick.missingMonth) {
    line("missing", t(lang, "home.notReady", { month: monthName(lang, pick.missingMonth), old: monthName(lang, program.monthStart) }));
  }
  if (isHome && pick.next) {
    const name = monthName(lang, pick.next.monthStart);
    line("next", t(lang, "home.nextReady", { month: name }), { label: t(lang, "home.openMonth", { month: name }), href: `${base}/${pick.next.id}` });
  }
  if (program && review && !readOnly) {
    const name = monthName(lang, program.monthStart);
    line("review", t(lang, review === "due" ? "home.reviewDue" : "home.reviewSent", { month: name }), {
      label: t(lang, review === "due" ? "home.reviewWrite" : "home.reviewSee"),
      href: `${base}/review?program=${reviewed ?? program.id}`,
    });
  }
  return items;
}

/** "Deniz Aydın" becomes "DA". */
export function initialsOf(name: string, lang: Lang): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toLocaleUpperCase(lang === "tr" ? "tr-TR" : "en-US"))
      .join("") || "A"
  );
}
