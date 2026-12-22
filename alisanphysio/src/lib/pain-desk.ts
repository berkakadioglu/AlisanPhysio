/** Alişan's side of a pain report: when it was, how it stands, and which exercise of the program it is about. Pure. */
import { adjustmentFor, applyAdjustments, type Adjustment } from "@/lib/adjustments";
import { sameExercise } from "@/lib/exercise-key";
import { t, type Lang } from "@/lib/i18n";
import type { PainReport } from "@/lib/pain";
import type { ViewDay, ViewExercise } from "@/lib/programme-view";
import { isUuid } from "@/lib/records";
import { zonedDateTimeParts } from "@/lib/scheduling";
import { dayAndMonth, daysBetween, weekdayName } from "@/lib/week";

/** "today 18:40", "Monday 18:40", "28 November 18:40" where Alişan is. */
export function whenText(lang: Lang, ms: number, now: Date, timeZone: string): string {
  const at = zonedDateTimeParts(new Date(ms), timeZone);
  const today = zonedDateTimeParts(now, timeZone).date;
  const ago = daysBetween(at.date, today);
  const day =
    ago <= 0
      ? t(lang, "desk.today")
      : ago === 1
        ? t(lang, "desk.yesterday")
        : ago < 7
          ? weekdayName(lang, at.date)
          : at.date.slice(0, 4) === today.slice(0, 4)
            ? dayAndMonth(lang, at.date)
            : `${dayAndMonth(lang, at.date)} ${at.date.slice(0, 4)}`;
  return `${day} ${at.time}`;
}

export const upperFirst = (lang: Lang, text: string): string => text.charAt(0).toLocaleUpperCase(lang) + text.slice(1);

/** The exercise a report names, the way the rest of the app names one. */
export const reportedExercise = (report: Pick<PainReport, "key" | "name">) => ({
  name: report.name,
  libraryId: isUuid(report.key) ? report.key : null,
});

/** What Alişan did about exactly this exercise. */
export const adjustmentOf = (report: Pick<PainReport, "key" | "name">, active: readonly Adjustment[]): Adjustment | null =>
  active.find((a) => sameExercise(a, reportedExercise(report))) ?? null;

export type ReportState = "skipped" | "changed" | "fine" | "answered" | null;

export function reportState(report: PainReport, active: readonly Adjustment[]): ReportState {
  const done = adjustmentOf(report, active);
  if (done) return done.kind === "skip" ? "skipped" : "changed";
  if (report.fineAt !== null) return "fine";
  return report.answer ? "answered" : null;
}

/**
 * The exercise in a program as the client sees it now, with its place in the
 * chain of changes: the reported one itself, what it was changed to, or the
 * change it already was when it hurt. Null when the program does not have it.
 */
export function exerciseInProgram(
  exercise: { name: string; libraryId: string | null },
  days: readonly ViewDay[],
  active: readonly Adjustment[],
  lang: Lang,
): ViewExercise | null {
  const record = { key: exercise.libraryId ?? "", name: exercise.name };
  const shownDays = applyAdjustments([...days], active, lang);
  for (const [i, day] of days.entries()) {
    for (const [j, planned] of day.exercises.entries()) {
      const shown = shownDays[i].exercises[j];
      if (sameExercise(record, planned) || sameExercise(record, shown)) return shown;
      // Changed twice: it was the one in between.
      for (let k = 1; k <= active.length; k++) {
        const step = adjustmentFor(planned, active.slice(0, k)).replacement;
        if (step && sameExercise(record, step)) return shown;
      }
    }
  }
  return null;
}
