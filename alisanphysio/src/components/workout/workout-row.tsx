"use client";

/**
 * One row of the programme list (components/programme-view): the row shell
 * (thumbnail + head button + the open body), its head text, the open body in
 * workout mode and on a day with one exercise, and the "Skipped today" line.
 *
 * The open body, top to bottom: the video when its thumbnail was tapped (full
 * screen width on phones, rounded from sm up), Watch demo, "Hold 3-5 sec on
 * every rep" or "At your own pace.", the ring timer, the tick buttons, "Skip
 * today", the Up next card, Tempo, the Goal (muted), How to do it (collapsed)
 * and Does it hurt?. No poster: the head's thumbnail plays the video. No
 * height animation (the scroll after a row change must land in one commit).
 */
import { useId, useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewExercise } from "@/lib/programme-view";
import { workoutCoaching, type ExerciseAsk } from "@/lib/workout";
import { RichBlocks } from "@/components/rich-text";
import YouTubeEmbed from "@/components/youtube-embed";
import CoachingView from "@/components/programme-view/coaching-view";
import HurtPanel from "./hurt-panel";
import { holdLine } from "./workout-text";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/**
 * The list's side gutters on phones (edge to edge there: the row content
 * lines up with the page, a playing video bleeds to the screen edge), and
 * from sm up (inside today's card).
 */
export interface RowGutter {
  /** The row's horizontal padding. */
  pad: string;
  /** Negative margins that take a video back to the list's edges on phones. */
  bleed: string;
  /** The player's control row gutter while the video bleeds. */
  controls: string;
}

/** The muted-loop player's translated texts. */
export function playerLabels(lang: Lang) {
  return {
    soundOn: t(lang, "wo.soundOn"),
    mute: t(lang, "wo.mute"),
    play: t(lang, "wo.player.play"),
    pause: t(lang, "wo.player.pause"),
    playingMuted: t(lang, "wo.player.muted"),
    playingSound: t(lang, "wo.player.sound"),
    paused: t(lang, "wo.player.paused"),
  };
}

/** The open row's video: edge to edge on phones (16:9, flush), rounded and at most max-w-xl from sm up. */
export function RowVideo({
  lang,
  exercise,
  videoId,
  autoplay,
  gutter,
}: {
  lang: Lang;
  exercise: ViewExercise;
  videoId: string;
  autoplay: boolean;
  gutter: RowGutter;
}) {
  return (
    <div className={`${gutter.bleed} sm:max-w-xl`}>
      <YouTubeEmbed
        id={videoId}
        title={exercise.name}
        playLabel={t(lang, "prog.playVideo", { name: exercise.name })}
        mode="muted-loop"
        labels={playerLabels(lang)}
        autoplay={autoplay}
        flush
        className="sm:rounded-xl"
        controlsClassName={gutter.controls}
      />
    </div>
  );
}

export function RowHeadText({
  lang,
  name,
  dose,
  optional,
  complete = false,
  partial = null,
}: {
  lang: Lang;
  name: string;
  /** The dose line (already "At your own pace" when there is none). */
  dose: string;
  optional: boolean;
  /** Workout mode: a finished row reads muted. */
  complete?: boolean;
  /** "1 of 3 done" on a collapsed, partly ticked row. */
  partial?: string | null;
}) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
      <span
        className={`break-words text-[15px] font-semibold leading-[1.3] [overflow-wrap:anywhere] ${
          complete ? "text-muted-foreground" : "text-foreground"
        }`}
      >
        {name}
      </span>
      <span
        className={`break-words text-[13px] font-bold tabular-nums [overflow-wrap:anywhere] ${
          complete ? "text-muted-foreground" : "text-brand"
        }`}
      >
        {dose}
      </span>
      {partial && <span className="text-xs font-bold text-foreground tabular-nums">{partial}</span>}
      {optional && (
        <span
          className="self-start rounded-full border border-border px-2 py-px text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground"
          data-twa-optional
        >
          {t(lang, "view.optional")}
        </span>
      )}
    </span>
  );
}

/** The li: thumbnail + head (a toggle button when the row can open) + the body while open. */
export function RowShell({
  rowRef,
  first,
  tinted = false,
  gutter,
  thumb,
  head,
  expandable,
  open,
  onToggle,
  children,
}: {
  rowRef: (el: HTMLLIElement | null) => void;
  first: boolean;
  /** The just-finished row (its Up next card shows) and a timer in its extra time. */
  tinted?: boolean;
  gutter: RowGutter;
  thumb: ReactNode;
  head: ReactNode;
  expandable: boolean;
  open: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  const panelId = useId();
  return (
    <li
      ref={rowRef}
      className={`scroll-mt-[calc(var(--twa-sticky-h,0px)+8px)] ${first ? "" : "border-t border-border"} ${
        tinted ? "bg-brand-tint" : ""
      }`}
      data-twa-row
    >
      <div className={`flex min-w-0 items-center gap-3 py-2.5 ${gutter.pad}`}>
        {thumb}
        {expandable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={onToggle}
            className={`flex min-h-11 min-w-0 flex-1 items-center gap-1.5 self-stretch rounded-lg text-left ${FOCUS}`}
          >
            {head}
            <ChevronDown
              aria-hidden
              className={`h-4 w-4 flex-none text-muted-foreground transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
            />
          </button>
        ) : (
          <div className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 self-stretch">{head}</div>
        )}
      </div>
      {expandable && (
        <div id={panelId} hidden={!open}>
          {open && children}
        </div>
      )}
    </li>
  );
}

/** "Skipped today: <name> · Undo" in place of an optional row skipped for this workout. */
export function SkippedRow({
  lang,
  name,
  first,
  gutter,
  onUndo,
}: {
  lang: Lang;
  name: string;
  first: boolean;
  gutter: RowGutter;
  onUndo: () => void;
}) {
  return (
    <li
      className={`flex min-w-0 items-center justify-between gap-2 py-0.5 ${gutter.pad} ${first ? "" : "border-t border-border"}`}
      data-twa-skipped
    >
      <span className="min-w-0 break-words text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
        {t(lang, "wo.skippedToday", { name })}
      </span>
      <button
        type="button"
        onClick={onUndo}
        className={`min-h-11 flex-none px-1 text-[13px] font-bold text-foreground underline underline-offset-[3px] ${FOCUS}`}
      >
        {t(lang, "wo.undo")}
      </button>
    </li>
  );
}

function HowTo({ lang, content }: { lang: Lang; content: ReturnType<typeof workoutCoaching>["howTo"] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (content.sections.length === 0) return null;
  return (
    <div className="border-t border-border">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={`flex min-h-[46px] w-full items-center justify-between gap-2 text-left text-[15px] font-bold text-foreground ${FOCUS}`}
      >
        {t(lang, "wo.howTo")}
        <ChevronDown
          aria-hidden
          className={`h-4 w-4 flex-none text-muted-foreground transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div id={id} hidden={!open} className="pb-1.5">
        {open && <CoachingView content={content} lang={lang} cuesLabel={false} />}
      </div>
    </div>
  );
}

/** The open body in workout mode (and on a day with one exercise). The slots are the parts only workout mode has. */
export function WorkoutRowBody({
  lang,
  exercise,
  ask,
  gutter,
  playing,
  ring,
  ticks,
  skip,
  card,
}: {
  lang: Lang;
  exercise: ViewExercise;
  ask: ExerciseAsk;
  gutter: RowGutter;
  /** The head's thumbnail was tapped: the video plays at the top. */
  playing: boolean;
  ring?: ReactNode;
  ticks: ReactNode;
  skip?: ReactNode;
  card?: ReactNode;
}) {
  const coaching = useMemo(() => workoutCoaching(exercise.instructions), [exercise.instructions]);
  const line = holdLine(lang, ask);
  return (
    <div className={`flex flex-col gap-3.5 pb-[18px] ${gutter.pad}`} data-twa-panel>
      {playing && exercise.videoId && (
        <RowVideo key={exercise.videoId} lang={lang} exercise={exercise} videoId={exercise.videoId} autoplay gutter={gutter} />
      )}
      {exercise.externalUrl && (
        <a
          href={exercise.externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-brand ${FOCUS}`}
        >
          {t(lang, "prog.watchDemo")} <span aria-hidden>↗</span>
        </a>
      )}
      {line && <p className="text-[15px] font-semibold text-foreground">{line}</p>}
      {ring}
      {ticks}
      {skip}
      {card}
      {coaching.tempo && (
        <p className="text-[15px] leading-normal text-foreground [overflow-wrap:anywhere]">
          <span className="font-bold">{t(lang, "wo.tempo")} · </span>
          {coaching.tempo}
        </p>
      )}
      {coaching.goal.length > 0 && <RichBlocks blocks={coaching.goal} size="base" className="text-muted-foreground" />}
      <HowTo lang={lang} content={coaching.howTo} />
      <HurtPanel lang={lang} name={exercise.name} />
    </div>
  );
}
