"use client";

/**
 * Browse mode's rows of the programme list (components/programme-view): a row
 * as today (video + the full coaching text when open) and the one-exercise
 * day's row (no workout mode, one "Mark as done today").
 */
import { useMemo } from "react";
import { t, type Lang } from "@/lib/i18n";
import { coachingContent } from "@/lib/coaching-blocks";
import type { ViewExercise } from "@/lib/programme-view";
import type { ExerciseAsk } from "@/lib/workout";
import ExerciseThumb from "@/components/workout/thumb";
import TickButtons from "@/components/workout/tick-buttons";
import { RowHeadText, RowShell, WorkoutRowBody, type RowGutter } from "@/components/workout/workout-row";
import { RowVideo } from "@/components/workout/row-video";
import { doseLine } from "@/components/workout/workout-text";
import CoachingView from "./coaching-view";

/**
 * Browse mode: a row as today (its video, mounted and playing muted as soon as
 * the row opens, + the full coaching text). No caption under the video: it
 * plays by itself, in place, with YouTube's own controls.
 */
export function BrowseRow({
  exercise,
  first,
  open,
  onToggle,
  onPlay,
  rowRef,
  gutter,
  lang,
}: {
  exercise: ViewExercise;
  first: boolean;
  open: boolean;
  /** The name area: open / close. */
  onToggle: () => void;
  /** The thumbnail: open the row (its video plays). */
  onPlay: () => void;
  rowRef: (el: HTMLLIElement | null) => void;
  gutter: RowGutter;
  lang: Lang;
}) {
  const content = useMemo(() => coachingContent(exercise.instructions), [exercise.instructions]);
  const videoId = exercise.videoId;
  const expandable = Boolean(videoId) || Boolean(exercise.externalUrl) || content.sections.length > 0;

  return (
    <RowShell
      rowRef={rowRef}
      first={first}
      gutter={gutter}
      expandable={expandable}
      open={open}
      onToggle={onToggle}
      thumb={
        <ExerciseThumb videoId={videoId} onPlay={onPlay} playLabel={t(lang, "prog.playVideo", { name: exercise.name })} />
      }
      head={<RowHeadText lang={lang} name={exercise.name} dose={doseLine(lang, exercise.dose)} optional={content.optional} />}
    >
      <div className={`space-y-3 pb-4 ${gutter.pad}`} data-twa-panel>
        {videoId && <RowVideo key={videoId} lang={lang} exercise={exercise} videoId={videoId} gutter={gutter} />}
        {exercise.externalUrl && (
          <a
            href={exercise.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            {t(lang, "prog.watchDemo")} <span aria-hidden>↗</span>
          </a>
        )}
        <CoachingView content={content} lang={lang} />
      </div>
    </RowShell>
  );
}

/** A day with one exercise: no workout mode; the row starts open with one "Mark as done today". */
export function SingleRow({
  lang,
  exercise,
  ask,
  open,
  doneToday,
  onToggle,
  onPlay,
  onMark,
  rowRef,
  gutter,
}: {
  lang: Lang;
  exercise: ViewExercise;
  ask: ExerciseAsk | undefined;
  open: boolean;
  doneToday: boolean;
  onToggle: () => void;
  onPlay: () => void;
  onMark: () => void;
  rowRef: (el: HTMLLIElement | null) => void;
  gutter: RowGutter;
}) {
  if (!ask) return null;
  return (
    <RowShell
      rowRef={rowRef}
      first
      gutter={gutter}
      expandable
      open={open}
      onToggle={onToggle}
      thumb={
        <ExerciseThumb
          videoId={exercise.videoId}
          complete={doneToday}
          onPlay={onPlay}
          playLabel={t(lang, "prog.playVideo", { name: exercise.name })}
        />
      }
      head={
        <RowHeadText
          lang={lang}
          name={exercise.name}
          dose={doseLine(lang, exercise.dose)}
          optional={ask.optional}
          complete={doneToday}
        />
      }
    >
      <WorkoutRowBody
        lang={lang}
        exercise={exercise}
        ask={ask}
        gutter={gutter}
        ticks={<TickButtons lang={lang} ask={ask} count={doneToday ? 1 : 0} oneExerciseDay onTick={onMark} />}
      />
    </RowShell>
  );
}
