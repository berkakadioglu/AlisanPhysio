"use client";

/**
 * EXERCISE screen of workout mode: top bar (Leave / day title / All
 * exercises), the video edge to edge (muted loop, sound button), then the
 * exercise: chips, name, the dose hero (big reps, the ring timer, or the free
 * text), set pills, the Goal, Tempo, "How to do it" and "Does it hurt?"; an
 * optional exercise first asks (the question card instead of the dose and the
 * details). The dock sits at the bottom.
 *
 * Phones in landscape (short screens): the video scrolls with the content,
 * otherwise the video stays and only the content scrolls.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, List, Timer, X } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay } from "@/lib/programme-view";
import {
  currentIndex,
  optionalPending,
  workoutCoaching,
  type ExerciseAsk,
  type PrimaryKind,
  type WorkoutSession,
} from "@/lib/workout";
import type { CoachingContent } from "@/lib/coaching-blocks";
import { RichBlocks } from "@/components/rich-text";
import YouTubeEmbed from "@/components/youtube-embed";
import CoachingView from "@/components/programme-view/coaching-view";
import RingTimer, { timerView } from "./ring-timer";
import WorkoutDock from "./workout-dock";
import type { SheetName } from "./workout-sheets";
import type { StepInput } from "./use-workout-session";

export function primaryLabelFor(lang: Lang, primary: PrimaryKind): string {
  switch (primary.kind) {
    case "set_done":
      return t(lang, "wo.p.setDone", { n: primary.set });
    case "next":
      return t(lang, "wo.p.next");
    case "start":
      return t(lang, "wo.p.start");
    case "pause":
      return t(lang, "wo.p.pause");
    case "resume":
      return t(lang, "wo.p.resume");
    case "other_side":
      return t(lang, "wo.p.otherSide");
    default:
      return t(lang, "wo.p.done");
  }
}

const ICON_BUTTON =
  "flex size-11 flex-none items-center justify-center rounded-full text-foreground transition hover:bg-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

export default function ExerciseScreen({
  lang,
  day,
  asks,
  session,
  now,
  primary,
  onPrimary,
  onStep,
  onOpenSheet,
}: {
  lang: Lang;
  day: ViewDay;
  asks: readonly ExerciseAsk[];
  session: WorkoutSession;
  now: number;
  primary: PrimaryKind;
  onPrimary: () => void;
  onStep: (input: StepInput) => void;
  onOpenSheet: (sheet: SheetName) => void;
}) {
  const index = currentIndex(session);
  const exercise = day.exercises[index];
  const ask = asks[index];
  const status = session.status[index];
  const optional = optionalPending(session, asks);
  const label = primaryLabelFor(lang, primary);
  const instructions = exercise?.instructions ?? null;
  const coaching = useMemo(() => workoutCoaching(instructions), [instructions]);
  const middleRef = useRef<HTMLDivElement>(null);
  const contentKey = `${session.pos}:${index}`;
  const shownAt = useRef(0);

  // A new exercise starts at the top (short screens scroll the video too).
  useEffect(() => {
    shownAt.current = Date.now();
    if (middleRef.current) middleRef.current.scrollTop = 0;
  }, [contentKey]);

  if (!exercise || !ask) return null;

  // A double tap on the last "Done" must not also tick off (or skip) the next
  // exercise: forward moves are ignored for a moment after a new one appears.
  const settled = () => Date.now() - shownAt.current >= 400;
  const press = () => {
    if (settled()) onPrimary();
  };
  const dockStep = (input: StepInput) => {
    if ((input.type === "skip" || input.type === "later") && !settled()) return;
    onStep(input);
  };

  const chips: string[] = [];
  if (ask.optional) chips.push(t(lang, "view.optional"));
  if (status === "later") chips.push(t(lang, "wo.chip.backFromLater"));
  if (status === "done") chips.push(t(lang, "wo.chip.done"));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-14 flex-none items-center justify-between gap-1 px-2">
        <button type="button" onClick={() => onOpenSheet("leave")} aria-label={t(lang, "wo.leaveAria")} className={ICON_BUTTON}>
          <X aria-hidden className="size-[22px]" />
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-[15px] font-bold text-foreground">{day.title}</p>
        <button type="button" onClick={() => onOpenSheet("list")} aria-label={t(lang, "wo.allExercises")} className={ICON_BUTTON}>
          <List aria-hidden className="size-[22px]" />
        </button>
      </header>

      {/* Said when the exercise changes (the primary keeps the focus). */}
      <p className="sr-only" aria-live="polite">
        {exercise.name}
      </p>

      <div
        ref={middleRef}
        className={`flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [@media(min-height:600px)]:overflow-hidden`}
      >
        {exercise.videoId && (
          <div className="flex-none bg-video-tile">
            <YouTubeEmbed
              key={exercise.videoId}
              id={exercise.videoId}
              title={exercise.name}
              playLabel={t(lang, "prog.playVideo", { name: exercise.name })}
              mode="muted-loop"
              soundOnLabel={t(lang, "wo.soundOn")}
              muteLabel={t(lang, "wo.mute")}
              flush
            />
          </div>
        )}

        <div
          key={contentKey}
          className={`flex flex-none flex-col gap-3.5 px-5 py-4 [@media(min-height:600px)]:min-h-0 [@media(min-height:600px)]:flex-1 [@media(min-height:600px)]:overflow-y-auto [@media(min-height:600px)]:overscroll-contain`}
        >
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {chips.map((chip) => (
                <span
                  key={chip}
                  className="rounded-full border border-border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground"
                >
                  {chip}
                </span>
              ))}
            </div>
          )}

          <h1 className="break-words font-display text-[26px] font-extrabold leading-[1.12] tracking-[-0.01em] text-foreground [overflow-wrap:anywhere]">
            {exercise.name}
          </h1>

          {optional ? (
            <div className="flex flex-col gap-1.5 rounded-2xl bg-brand-tint p-4">
              <p className="text-base font-bold text-foreground">{t(lang, "wo.opt.title")}</p>
              <p className="text-[15px] leading-normal text-foreground">{t(lang, "wo.opt.body")}</p>
              <p className="text-[13px] text-muted-foreground">{t(lang, "wo.opt.note")}</p>
            </div>
          ) : (
            <>
              <DoseHero
                lang={lang}
                ask={ask}
                ring={
                  ask.kind === "time" ? (
                    <RingTimer
                      key={`${contentKey}:${session.sets[index]}:${session.side}:${status ?? ""}:${session.startedAt}`}
                      view={timerView(lang, ask, session, now, primary, label)}
                      label={label}
                      onPress={press}
                      sideLabel={
                        ask.timedSides === 2 ? t(lang, session.side === 1 ? "wo.firstSide" : "wo.otherSide") : null
                      }
                    />
                  ) : null
                }
              />
              {ask.sets > 1 && <SetPills lang={lang} total={ask.sets} done={status === "done" ? ask.sets : session.sets[index]} />}
            </>
          )}

          {exercise.externalUrl && (
            <a
              href={exercise.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
            >
              {t(lang, "prog.watchDemo")} <span aria-hidden>↗</span>
            </a>
          )}

          {!optional && (
            <>
              {coaching.goal.length > 0 && <RichBlocks blocks={coaching.goal} size="base" className="text-muted-foreground" />}
              {coaching.tempo && (
                <p className="text-[15px] leading-normal text-foreground [overflow-wrap:anywhere]">
                  <span className="font-bold">{t(lang, "wo.tempo")} · </span>
                  {coaching.tempo}
                </p>
              )}
              {coaching.howTo.sections.length > 0 && <HowTo lang={lang} content={coaching.howTo} />}
              <button
                type="button"
                onClick={() => onOpenSheet("hurt")}
                className="min-h-11 self-start text-sm font-semibold text-muted-foreground underline underline-offset-[3px] transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"
              >
                {t(lang, "wo.hurt")}
              </button>
            </>
          )}
        </div>
      </div>

      <WorkoutDock
        lang={lang}
        day={day}
        session={session}
        optional={optional}
        primaryLabel={label}
        onPrimary={press}
        onStep={dockStep}
      />
    </div>
  );
}

function DoseHero({ lang, ask, ring }: { lang: Lang; ask: ExerciseAsk; ring: ReactNode }) {
  if (ask.kind === "time") return <>{ring}</>;

  if (ask.kind === "free") {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-[17px] font-semibold leading-[1.45] text-foreground [overflow-wrap:anywhere]">
          {ask.free.trim() || t(lang, "wo.free.none")}
        </p>
        {ask.side && <p className="text-[15px] font-bold text-brand">{t(lang, "wo.eachSide")}</p>}
      </div>
    );
  }

  const holdUnit = t(lang, ask.holdUnit === "min" ? "wo.unit.min" : "wo.unit.sec");
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
        <span className="font-display text-[64px] font-extrabold leading-[0.9] tracking-[-0.03em] text-foreground tabular-nums">
          {ask.amount}
        </span>
        <span className="flex flex-col gap-0.5 pb-1">
          <span className="text-[17px] font-semibold text-foreground">
            {t(lang, ask.amount === "1" ? "wo.unit.rep" : "wo.unit.reps")}
          </span>
          {ask.side && <span className="text-[15px] font-bold text-brand">{t(lang, "wo.eachSide")}</span>}
        </span>
      </div>
      {ask.kind === "reps_hold" && ask.hold && (
        <p className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
          <Timer aria-hidden className="size-[18px] flex-none text-brand" />
          {t(lang, "wo.hold", { hold: `${ask.hold} ${holdUnit}` })}
        </p>
      )}
    </div>
  );
}

function SetPills({ lang, total, done }: { lang: Lang; total: number; done: number }) {
  const finished = done >= total;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span aria-hidden className="flex flex-wrap gap-2">
        {Array.from({ length: total }, (_, k) => (
          <span
            key={k}
            className={`flex size-11 items-center justify-center rounded-full text-base font-bold ${
              k < done
                ? "bg-play-badge text-play-badge-fg"
                : k === done
                  ? "border-2 border-brand text-foreground"
                  : "border-2 border-border text-muted-foreground"
            }`}
          >
            {k + 1}
          </span>
        ))}
      </span>
      <span className="ml-1.5 text-sm font-semibold text-muted-foreground">
        {finished ? t(lang, "wo.allSetsDone") : t(lang, "wo.setOf", { n: done + 1, total })}
      </span>
    </div>
  );
}

function HowTo({ lang, content }: { lang: Lang; content: CoachingContent }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="border-t border-border">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-12 w-full items-center justify-between gap-3 text-left text-[15px] font-bold text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      >
        {t(lang, "wo.howTo")}
        <ChevronDown
          aria-hidden
          className={`size-4 flex-none text-muted-foreground motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div id={panelId} hidden={!open} className="pb-2">
        {open && <CoachingView content={content} lang={lang} cuesLabel={false} />}
      </div>
    </div>
  );
}
