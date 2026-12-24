"use client";

/**
 * The program on the private link page (/p/<token>): Alişan's notes, the days
 * as pictures, and the workout deck of the open day (`?day=N`). The client's
 * own pages show the same days and the same deck inside the chat
 * (components/client-home). No exercise totals anywhere.
 */
import { useId, useMemo, useState } from "react";
import { coachWhatsAppUrl } from "@/lib/brand";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay } from "@/lib/programme-view";
import { isRichTextEmpty, richTextToPlain } from "@/lib/rich-text";
import { localDay } from "@/lib/week";
import { dailyDay, workoutDays } from "@/lib/workout-days";
import RichText from "@/components/rich-text";
import DailyRoutine from "@/components/daily/daily-routine";
import { useDaily } from "@/components/daily/use-daily";
import Deck from "@/components/deck/deck";
import DayCards from "./day-cards";
import { useProgramme } from "./use-programme";

/** Notes longer than this start folded to a few lines, with "Read more". */
const NOTES_FOLD_CHARS = 320;

export default function ProgrammeView({
  lang,
  title,
  notes,
  days,
  workoutScope,
}: {
  lang: Lang;
  title: string;
  notes: string | null;
  days: ViewDay[];
  workoutScope: string | null;
}) {
  const training = useMemo(() => workoutDays(days), [days]);
  const daily = useMemo(() => dailyDay(days), [days]);
  const { open, openDay, closeDay, workouts, states, today, warmId } = useProgramme({ title, days: training, allDays: days, workoutScope });
  const [routine, setRoutine] = useState(false);

  return (
    <div className="min-w-0" data-twa-programme>
      <link rel="preconnect" href="https://www.youtube-nocookie.com" />
      <link rel="preconnect" href="https://i.ytimg.com" />
      {!isRichTextEmpty(notes) && <Notes notes={notes} lang={lang} />}

      {days.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-dashed border-border bg-surface/40 px-5 py-10 text-center text-sm text-subtle-foreground">
          {t(lang, "prog.noExercises")}
        </p>
      ) : (
        <div className="mt-6">
          {training.length > 0 && <DayCards lang={lang} days={training} states={states} today={today} onOpen={openDay} />}
          {daily && <LinkDaily lang={lang} day={daily} dayNumber={training.length + 1} scope={workoutScope} today={states ? today : null} onSheet={setRoutine} />}
        </div>
      )}

      {training.length > 0 && (
        <Deck
          lang={lang}
          days={training}
          open={open}
          warmId={warmId}
          workouts={workouts}
          log={workouts.log}
          preview={false}
          account={null}
          keptWhere={() => "phone"}
          askCoach={coachWhatsAppUrl}
          resting={routine}
          onClose={closeDay}
        />
      )}
    </div>
  );
}

/** The daily routine after the days: ticked on this phone only. */
function LinkDaily({
  lang,
  day,
  dayNumber,
  scope,
  today,
  onSheet,
}: {
  lang: Lang;
  day: ViewDay;
  dayNumber: number;
  scope: string | null;
  /** Null until the phone was read. */
  today: string | null;
  onSheet: (open: boolean) => void;
}) {
  const desk = useDaily({ day, program: scope ?? "", scope, today: today ?? localDay(0) });
  return <DailyRoutine lang={lang} day={day} dayNumber={dayNumber} desk={desk} askCoach={coachWhatsAppUrl} className="mt-3 rounded-[18px] border border-border bg-brand-tint px-3" onSheet={onSheet} />;
}

/** Notes from Alişan. */
function Notes({ notes, lang }: { notes: string | null; lang: Lang }) {
  const long = useMemo(() => richTextToPlain(notes).length > NOTES_FOLD_CHARS, [notes]);
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const folded = long && !expanded;
  return (
    <section className="mt-5 min-w-0 rounded-2xl bg-brand-tint p-4 sm:p-5" data-twa-notes>
      <p className="text-sm font-bold text-brand">{t(lang, "prog.notesFrom")}</p>
      <div id={bodyId} className={`relative mt-1.5 ${folded ? "max-h-[7.4rem] overflow-hidden" : ""}`}>
        <RichText value={notes} size="base" className="text-foreground" />
        {folded && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-brand-tint to-transparent"
          />
        )}
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {expanded ? t(lang, "view.showLess") : t(lang, "view.readMore")}
        </button>
      )}
    </section>
  );
}
