"use client";

/**
 * THE program view, used by the private link page (/p/<token>), the client's
 * own page and the staff "view as client" preview: Alişan's notes, the days as
 * pictures, and the workout deck of the open day (`?day=N`). No exercise
 * totals anywhere.
 */
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { t, type Lang } from "@/lib/i18n";
import { pageTitle } from "@/lib/brand";
import type { ViewDay } from "@/lib/programme-view";
import { isRichTextEmpty, richTextToPlain } from "@/lib/rich-text";
import { localDay } from "@/lib/week";
import { isStarted, lastEntryFor } from "@/lib/workout";
import RichText from "@/components/rich-text";
import Deck from "@/components/deck/deck";
import { useNow } from "@/components/deck/use-now";
import { useDayWorkouts } from "@/components/workout/use-day-workouts";
import DayCards, { type DayState } from "./day-cards";
import { useOpenDay } from "./use-open-day";

/** Notes longer than this start folded to a few lines, with "Read more". */
const NOTES_FOLD_CHARS = 320;

export default function ProgrammeView({
  lang,
  title,
  notes,
  days,
  beforeDays,
  workoutScope,
}: {
  lang: Lang;
  /** The page's own title: back on the days, the tab says it again. */
  title: string;
  notes: string | null;
  days: ViewDay[];
  /** Rendered between the notes and the days (the monthly review action). */
  beforeDays?: ReactNode;
  /**
   * Where the workouts are kept on this device: the program id on the client's
   * dashboard, a hash of the link token on the link page; null = the staff
   * preview, kept in memory only.
   */
  workoutScope: string | null;
}) {
  const { open, openDay, closeDay } = useOpenDay(days.length);
  const workouts = useDayWorkouts({ days, scope: workoutScope });
  const now = useNow(true, 60_000);
  const today = localDay(now);

  const states = useMemo<DayState[] | null>(() => {
    if (!workouts.ready || !now) return null;
    return days.map((_, i) => {
      const last = lastEntryFor(workouts.log, i + 1);
      return {
        running: isStarted(workouts.sessionFor(i)),
        last: last && { day: localDay(last.finishedAt), seconds: last.seconds },
      };
    });
  }, [workouts, days, now]);

  // The running day, else the first one: its first video is made ready.
  const likely = Math.max(0, days.findIndex((_, i) => isStarted(workouts.sessionFor(i))));
  const warmId = days[likely]?.exercises[workouts.sessionFor(likely)?.at ?? 0]?.videoId ?? null;

  const openTitle = open === null ? null : days[open]?.title;
  useEffect(() => {
    document.title = openTitle ? pageTitle(openTitle) : title;
  }, [openTitle, title]);

  return (
    <div className="min-w-0" data-twa-programme>
      <link rel="preconnect" href="https://www.youtube-nocookie.com" />
      <link rel="preconnect" href="https://i.ytimg.com" />
      {!isRichTextEmpty(notes) && <Notes notes={notes} lang={lang} />}

      {beforeDays}

      {days.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-dashed border-border bg-surface/40 px-5 py-10 text-center text-sm text-subtle-foreground">
          {t(lang, "prog.noExercises")}
        </p>
      ) : (
        <div className="mt-6">
          <DayCards lang={lang} days={days} states={states} today={today} onOpen={openDay} />
        </div>
      )}

      {days.length > 0 && (
        <Deck
          lang={lang}
          days={days}
          open={open}
          warmId={warmId}
          workouts={workouts}
          saved={workoutScope !== null}
          onClose={closeDay}
        />
      )}
    </div>
  );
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
