"use client";

/**
 * Progress: showing up, in words. The week, the month, each day of the
 * program; body measurements wait in a sheet. Counts what the server has and
 * what only this phone knows yet, like the week on the home.
 */
import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Ruler } from "lucide-react";
import { MeasurementsSheet } from "@/app/dashboard/progress/measurements";
import LinkPulse from "@/components/client-home/link-pulse";
import Still from "@/components/deck/still";
import { useNow } from "@/components/deck/use-now";
import { SHEET_BUTTON_MAIN } from "@/components/sheet";
import MonthGrid from "@/components/training/month-grid";
import WeekRow from "@/components/training/week-row";
import { recordWorkout, useOutbox } from "@/components/workout/outbox";
import { usePhoneLogs } from "@/components/workout/use-phone-logs";
import { perDay, totals } from "@/lib/client-training";
import { t, workoutsCount, type Lang } from "@/lib/i18n";
import { nextMonthISO } from "@/lib/month";
import { amountText, dayLine, monthsWith, weekStory, withPhone } from "@/lib/progress";
import type { ProgressPageData } from "@/lib/progress-data";
import { addDays, localDay, monthName } from "@/lib/week";
import { countedWorkouts, workoutDays } from "@/lib/workout-days";
import type { WorkoutLogEntry } from "@/lib/workout";
import styles from "./progress.module.css";

const NOTHING: readonly string[] = [];
const HEADING = "font-display text-[21px] font-extrabold leading-tight tracking-tight text-foreground";
const ARROW =
  "grid size-11 place-items-center rounded-full bg-pill text-foreground transition active:scale-95 disabled:opacity-35 motion-reduce:transform-none focus-visible:outline-2 focus-visible:outline-brand";

export default function ProgressView({
  lang,
  home,
  clientId,
  data,
  readOnly = false,
}: {
  lang: Lang;
  /** Where the program is: "/dashboard", or the staff preview's. */
  home: string;
  clientId: string;
  data: ProgressPageData;
  readOnly?: boolean;
}) {
  const { training, program, programIds } = data;
  const now = useNow(!readOnly, 60_000);
  const onPhone = now > 0 && !readOnly;
  const today = onPhone ? localDay(now) : data.today;
  // Workouts that still wait are sent from here too.
  const recorder = readOnly || data.staff ? null : clientId;
  useOutbox(training.ready ? recorder : null);
  const onClosed = useCallback(
    (program: string, entry: WorkoutLogEntry) => {
      if (recorder) recordWorkout(recorder, program, entry);
    },
    [recorder],
  );
  const phone = usePhoneLogs(readOnly ? NOTHING : programIds, onClosed);
  const workouts = useMemo(() => countedWorkouts(withPhone(training.workouts, phone), data.days), [training.workouts, phone, data.days]);
  const story = weekStory(lang, workouts, today);

  const current = `${today.slice(0, 7)}-01`;
  const months = monthsWith(workouts, today);
  const [asked, setAsked] = useState<string | null>(null);
  const month = asked && months.includes(asked) ? asked : current;
  const at = months.indexOf(month);
  const lastDay = addDays(nextMonthISO(month), -1);
  const inMonth = workouts.filter((w) => w.day >= month && w.day <= lastDay);
  const sum = totals(inMonth, month, lastDay);
  const name = monthName(lang, month);
  const ofProgram = program ? workoutDays(program.days) : [];
  const days = program && month === current ? perDay(inMonth, program.id, ofProgram.map((d) => d.title)) : [];

  const [measuring, setMeasuring] = useState(false);

  return (
    <div className={styles.page} data-twa-progress={story ? (story.quiet ? "quiet" : "trained") : "empty"}>
      <div className={styles.columns}>
        <section>
          <h1 className="text-balance font-display text-[31px] font-extrabold leading-[1.06] tracking-[-0.02em] text-foreground md:text-[36px]">
            {story ? story.title : t(lang, "progress.empty")}
          </h1>
          <p className="mb-4 mt-2 text-[16.5px] leading-snug text-foreground/85">{story ? story.line : t(lang, "progress.emptyBody")}</p>
          {story && <WeekRow dots={story.dots} lang={lang} />}
          {(!story || story.quiet) && program && (
            <Link href={home} className={`${SHEET_BUTTON_MAIN} mt-[18px]`}>
              <LinkPulse>{t(lang, "progress.open")}</LinkPulse>
            </Link>
          )}
        </section>

        {story && (
          <section className={styles.month} aria-labelledby="twa-progress-month">
            <div className="flex min-h-11 items-center gap-2">
              <h2 id="twa-progress-month" aria-live="polite" className={`${HEADING} flex-1`}>
                {month.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${month.slice(0, 4)}`}
              </h2>
              {months.length > 1 && (
                <>
                  <button type="button" disabled={at === 0} onClick={() => setAsked(months[at - 1])} aria-label={t(lang, "progress.earlierMonth")} className={ARROW}>
                    <ChevronLeft aria-hidden className="size-5" />
                  </button>
                  <button
                    type="button"
                    disabled={at === months.length - 1}
                    onClick={() => setAsked(months[at + 1])}
                    aria-label={t(lang, "progress.laterMonth")}
                    className={ARROW}
                  >
                    <ChevronRight aria-hidden className="size-5" />
                  </button>
                </>
              )}
            </div>
            <p className="mb-3 mt-0.5 text-[15.5px] text-foreground/85">
              {sum.workouts > 0
                ? `${workoutsCount(lang, sum.workouts)}, ${amountText(lang, sum.exercises, sum.seconds)}.`
                : t(lang, "client.noTraining", { month: name })}
            </p>
            <MonthGrid lang={lang} month={month} trained={inMonth.map((w) => w.day)} opened={[]} today={today} />
          </section>
        )}

        {story && days.length > 0 && (
          <section className={styles.days} aria-labelledby="twa-progress-days" data-twa-progress-days>
            <h2 id="twa-progress-days" className={`${HEADING} mb-1`}>
              {t(lang, "progress.days")}
            </h2>
            <ul>
              {ofProgram.map((day, i) => (
                <li key={i} className="flex min-h-[62px] items-center gap-[13px] border-t border-border py-[9px] first:border-t-0">
                  <span aria-hidden className="h-11 w-[58px] flex-none overflow-hidden rounded-[10px]">
                    <Still videoId={day.picture} lazy />
                  </span>
                  <span className="min-w-0 flex-1 leading-snug">
                    <span className="block font-semibold text-foreground [overflow-wrap:anywhere]">{day.title}</span>
                    <span className="block text-[14.5px] text-muted-foreground">{dayLine(lang, days[i], today)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className={styles.foot}>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setMeasuring(true)}
          className="flex min-h-11 items-center gap-[9px] rounded-full bg-pill pl-3.5 pr-[17px] text-[15px] font-semibold text-foreground shadow-soft transition active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-reduce:transform-none"
        >
          <Ruler aria-hidden strokeWidth={2.2} className="size-5 text-brand" />
          {t(lang, "measure.title")}
        </button>
      </div>
      {measuring && (
        <MeasurementsSheet
          lang={lang}
          measurements={data.measurements}
          heightCm={data.heightCm}
          today={today}
          readOnly={readOnly}
          onClose={() => setMeasuring(false)}
        />
      )}
    </div>
  );
}
