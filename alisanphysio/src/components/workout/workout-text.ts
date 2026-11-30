/**
 * Workout mode's wording, pure (no React, no DOM, no clock of its own): the
 * "Last done" line, the done card's summary, the WhatsApp texts, the tick
 * button labels, the hold / own pace line and what the ring timer says.
 * tests/workout-list.test.cjs drives every helper with fixed timestamps.
 *
 * Dates: "today" / "yesterday" / the weekday name within 6 days, else a
 * short "12 Nov" / "12 Kas". Only rendered after mount (the log lives on the
 * phone), so the Intl weekday never meets a server render.
 */
import { t, type Lang } from "@/lib/i18n";
import { tickColumns, tickLayout, type ExerciseAsk, type TimerState, type WorkoutLogEntry } from "@/lib/workout";

const DAY_MS = 86_400_000;
/** Deterministic short month names (same as lib/i18n's), for "12 Nov" / "12 Kas". */
const MONTHS: Record<Lang, readonly string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  tr: ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"],
};

/** Local calendar days from `earlier` to `later` (0 = the same local day). DST-safe. */
export function calendarDaysBetween(earlier: number, later: number): number {
  const day = (ms: number) => {
    const d = new Date(ms);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  };
  return Math.round((day(later) - day(earlier)) / DAY_MS);
}

export const sameLocalDay = (a: number, b: number): boolean => calendarDaysBetween(a, b) === 0;

/** "today", "yesterday", "Monday" (2 to 6 days ago), else "12 Nov". */
export function lastDoneWhen(lang: Lang, at: number, now: number): string {
  const diff = calendarDaysBetween(at, now);
  if (diff <= 0) return t(lang, "wo.when.today");
  if (diff === 1) return t(lang, "wo.when.yesterday");
  const date = new Date(at);
  if (diff <= 6) return date.toLocaleDateString(lang === "tr" ? "tr-TR" : "en-CA", { weekday: "long" });
  return `${date.getDate()} ${MONTHS[lang][date.getMonth()]}`;
}

const hasMinutes = (entry: WorkoutLogEntry): entry is WorkoutLogEntry & { minutes: number } =>
  typeof entry.minutes === "number" && entry.minutes > 0;

/** "Last done Monday · 41 min", or "Last done today" for an entry without minutes. */
export function lastDoneText(lang: Lang, entry: WorkoutLogEntry, now: number): string {
  const when = lastDoneWhen(lang, entry.finishedAt, now);
  return hasMinutes(entry) ? t(lang, "wo.lastDoneMin", { when, n: entry.minutes }) : t(lang, "wo.lastDone", { when });
}

/** The newest entry for `dayNumber` dated on `now`'s local day (a one-exercise day's "Done today"), or null. */
export function todayEntryFor(log: readonly WorkoutLogEntry[], dayNumber: number, now: number): WorkoutLogEntry | null {
  return log.find((e) => e.dayNumber === dayNumber && sameLocalDay(e.finishedAt, now)) ?? null;
}

/**
 * "41 min · everything ticked. Kept on this phone for now.", "· everything
 * done." when the Finish panel marked the rest (done + marked covers every
 * required exercise, but not all of them were ticked), else "· partial."; or
 * the same without minutes.
 */
export function doneSummary(lang: Lang, entry: WorkoutLogEntry): string {
  const kind = entry.done >= entry.total ? "all" : entry.done + (entry.marked ?? 0) >= entry.total ? "marked" : "partial";
  const sum = hasMinutes(entry)
    ? t(lang, kind === "all" ? "wo.done.sumAll" : kind === "marked" ? "wo.done.sumMarked" : "wo.done.sumPartial", { n: entry.minutes })
    : t(lang, kind === "all" ? "wo.done.sumAllNoMin" : kind === "marked" ? "wo.done.sumMarkedNoMin" : "wo.done.sumPartialNoMin");
  return `${sum} ${t(lang, "wo.done.kept")}`;
}

/** The "Tell Alişan" text: "Lower body done, 41 min. Left out: Spanish Squat." */
export function doneMessage(lang: Lang, entry: WorkoutLogEntry): string {
  const head = hasMinutes(entry)
    ? t(lang, "wo.wa.done", { day: entry.dayTitle, n: entry.minutes })
    : t(lang, "wo.wa.doneNoMin", { day: entry.dayTitle });
  if (entry.leftOut.length === 0) return head;
  return `${head} ${t(lang, "wo.wa.leftOut", { names: entry.leftOut.join(", ") })}`;
}

/** The "Message Alişan" text of Does it hurt?. */
export const hurtMessage = (lang: Lang, name: string): string => t(lang, "wo.hurt.text", { name });

/** A row head's dose line: the prescription, or "At your own pace" when there is none. */
export const doseLine = (lang: Lang, dose: string | null): string => dose ?? t(lang, "wo.ownPaceDose");

/** Under the video of an open row: "Hold 3-5 sec on every rep", "At your own pace." (free dose), else null. */
export function holdLine(lang: Lang, ask: ExerciseAsk): string | null {
  if (ask.kind === "reps_hold" && ask.hold) {
    const unit = t(lang, ask.holdUnit === "min" ? "wo.unit.min" : "wo.unit.sec");
    return t(lang, "wo.hold", { hold: `${ask.hold} ${unit}` });
  }
  if (ask.kind === "free") return t(lang, "wo.ownPace");
  return null;
}

// --- tick buttons -------------------------------------------------------------

export interface TickBox {
  /** The box index for lib/workout's tick{position, box}. */
  box: number;
  /** Visible text while not ticked. */
  label: string;
  /** Visible text while ticked ("Done" for a single unit, else the same). */
  pressedLabel: string;
  /** Stable accessible name (the unpressed label, with its set for sets × sides). */
  aria: string;
}

export interface TickGroup {
  /** "Set 2" over a line of First side / Other side, else null. */
  caption: string | null;
  columns: number;
  boxes: TickBox[];
}

/**
 * The tick buttons of one row, in groups: one "Mark as done" (or the
 * one-exercise day's "Mark as done today"), "Set 1".."Set N", "First side" /
 * "Other side", or one line per set with First side / Other side.
 */
export function tickGroups(lang: Lang, ask: ExerciseAsk, oneExerciseDay = false): TickGroup[] {
  const same = (box: number, label: string): TickBox => ({ box, label, pressedLabel: label, aria: label });
  if (oneExerciseDay) {
    const label = t(lang, "wo.tick.markToday");
    return [{ caption: null, columns: 1, boxes: [{ box: 0, label, pressedLabel: t(lang, "wo.tick.doneToday"), aria: label }] }];
  }
  const first = t(lang, "wo.firstSide");
  const other = t(lang, "wo.otherSide");
  switch (tickLayout(ask)) {
    case "single": {
      const label = t(lang, "wo.tick.mark");
      return [{ caption: null, columns: 1, boxes: [{ box: 0, label, pressedLabel: t(lang, "wo.tick.done"), aria: label }] }];
    }
    case "sides":
      return [{ caption: null, columns: 2, boxes: [same(0, first), same(1, other)] }];
    case "set-sides":
      return Array.from({ length: ask.sets }, (_, k) => ({
        caption: t(lang, "wo.tick.set", { n: k + 1 }),
        columns: 2,
        boxes: [first, other].map((side, s) => ({
          box: k * 2 + s,
          label: side,
          pressedLabel: side,
          aria: t(lang, "wo.tick.setSide", { n: k + 1, side }),
        })),
      }));
    default:
      return [
        {
          caption: null,
          columns: tickColumns(ask.units),
          boxes: Array.from({ length: ask.units }, (_, k) => same(k, t(lang, "wo.tick.set", { n: k + 1 }))),
        },
      ];
  }
}

// --- the ring timer -------------------------------------------------------------

/** m:ss. Counting down rounds up (a timer never shows 0:00 before it is done). */
export function formatClock(ms: number, roundUp = false): string {
  const total = Math.max(0, roundUp ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export interface RingView {
  /** The big m:ss, or null when the ring shows its check (extra time, done). */
  clock: string | null;
  /** The small word under it: "tap to start", "left", "paused", "+0:05", "done". */
  small: string;
  /** Plain text next to the ring: "First side", "Set 2, Other side", "Set 2", or null. */
  side: string | null;
  hint: string;
  /** The ring button's accessible name. */
  aria: string;
}

/** What a timed row's ring says (lib/workout's timerState + timedUnit + the row's ticks). */
export function ringView(
  lang: Lang,
  ask: ExerciseAsk,
  state: TimerState,
  unit: { side: 0 | 1; set: number },
  ticks: number,
): RingView {
  const sideWord = t(lang, unit.side === 0 ? "wo.firstSide" : "wo.otherSide");
  const side =
    state.phase === "done" || ask.units <= 1
      ? null
      : ask.timedSides === 2
        ? ask.sets > 1
          ? t(lang, "wo.tick.setSide", { n: unit.set, side: sideWord })
          : sideWord
        : t(lang, "wo.tick.set", { n: unit.set });
  const aria = (text: string) => t(lang, "wo.timer.aria", { state: text });
  switch (state.phase) {
    case "done": {
      const small = t(lang, "wo.timer.done");
      return { clock: null, small, side, hint: t(lang, "wo.timer.hintDone"), aria: aria(small) };
    }
    case "extra": {
      const small = `+${formatClock(state.extraMs)}`;
      const hint =
        ask.highSec > ask.lowSec
          ? t(lang, "wo.timer.hintExtra", { max: formatClock(ask.highSec * 1000) })
          : t(lang, "wo.timer.hintExtraFixed");
      return { clock: null, small, side, hint, aria: aria(`${t(lang, "wo.timer.done")} ${small}`) };
    }
    case "running":
    case "paused": {
      const clock = formatClock(state.remainingMs, true);
      const small = t(lang, state.phase === "running" ? "wo.timer.left" : "wo.timer.paused");
      const hint = t(lang, state.phase === "running" ? "wo.timer.hintPause" : "wo.timer.hintResume");
      return { clock, small, side, hint, aria: aria(`${clock} ${small}`) };
    }
    default: {
      const clock = formatClock(state.remainingMs, true);
      const small = t(lang, "wo.timer.tapToStart");
      const hint =
        ticks <= 0
          ? t(lang, "wo.timer.hintStart")
          : ask.timedSides === 2 && unit.side === 1
            ? t(lang, "wo.timer.hintOther")
            : t(lang, "wo.timer.hintNextSet");
      return { clock, small, side, hint, aria: aria(`${clock} ${small}`) };
    }
  }
}
