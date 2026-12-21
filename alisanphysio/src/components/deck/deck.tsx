"use client";

/**
 * The workout deck: a day's exercises side by side, one on the screen. A layer
 * over the page, mounted while the days are shown, because the ONE YouTube
 * player lives in it: it is prepared there and never moves in the document
 * (moving an iframe reloads it).
 *
 * The body (bar, tiles, pages, set button) is made new for every day; the
 * player is its sibling and lies over the place the page leaves for it
 * (deck.module.css keeps both in the same variables).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay, ViewExercise } from "@/lib/programme-view";
import { hasTicks, nextPosition, type ExerciseAsk, type WorkoutLogEntry, type WorkoutSession } from "@/lib/workout";
import { youtubeListThumb, youtubeThumb } from "@/lib/youtube";
import type { DayWorkouts } from "@/components/workout/use-day-workouts";
import { useWakeLock } from "@/components/workout/use-wake-lock";
import Sheet from "@/components/sheet";
import { beep } from "./beep";
import DeckDock from "./deck-dock";
import DeckPage, { AllSteps } from "./deck-page";
import DeckPlayer from "./deck-player";
import { AllExercisesSheet, FinishedScreen, FinishSheet, Stopwatch, Tiles } from "./deck-parts";
import { useModalLayer } from "./use-modal-layer";
import { usePager } from "./use-pager";
import styles from "./deck.module.css";

const TIMER_MS = 200;
const TOAST_MS = 6000;

/** What later screens hang on an exercise's page. */
export interface DeckExtras {
  note?: (exercise: ViewExercise, position: number) => ReactNode;
  pill?: (exercise: ViewExercise, position: number) => ReactNode;
}

export default function Deck({
  lang,
  days,
  open,
  warmId,
  workouts,
  saved,
  extras,
  onClose,
}: {
  lang: Lang;
  days: ViewDay[];
  /** The open day's index; null shows the days. */
  open: number | null;
  /** The video the client would most likely start with. */
  warmId: string | null;
  workouts: DayWorkouts;
  /** False in the staff preview. */
  saved: boolean;
  extras?: DeckExtras;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  /** The day in the layer: it stays while the layer fades out. */
  const [dayIndex, setDayIndex] = useState(open);
  const [moving, setMoving] = useState(false);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [finished, setFinished] = useState<{ entry: WorkoutLogEntry; session: WorkoutSession } | null>(null);

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open !== null) {
      setDayIndex(open);
      setFinished(null);
      setMoving(false);
    }
  }

  const day = dayIndex === null ? undefined : days[dayIndex];
  const session = finished?.session ?? (dayIndex === null || !day ? null : workouts.sessionFor(dayIndex));
  const at = session?.at ?? 0;
  const exercise = day?.exercises[at];

  // Another number for every exercise shown: the player answers for this one only.
  const place = `${open}:${at}`;
  const [visit, setVisit] = useState({ place, n: 0 });
  if (visit.place !== place) setVisit({ place, n: visit.n + 1 });

  const running = open !== null && !finished && session?.since != null;
  const { requestWakeLock } = useWakeLock(running);
  useModalLayer(rootRef, open !== null);

  const onFailed = useCallback((id: string) => setFailed((ids) => (ids.has(id) ? ids : new Set(ids).add(id))), []);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={day?.title}
      tabIndex={-1}
      inert={open === null}
      data-twa-open={open !== null || undefined}
      className={styles.deck}
      data-twa-deck
    >
      {day && dayIndex !== null && session && day.exercises.length > 0 && (
        <DeckBody
          key={dayIndex}
          lang={lang}
          day={day}
          dayIndex={dayIndex}
          open={open !== null}
          asks={workouts.asks[dayIndex]}
          session={session}
          workouts={workouts}
          saved={saved}
          extras={extras}
          failed={failed}
          finished={finished?.entry ?? null}
          onFinished={(entry) => setFinished({ entry, session })}
          onMoving={setMoving}
          onGesture={requestWakeLock}
          onClose={onClose}
        />
      )}
      <DeckPlayer
        videoId={exercise?.videoId ?? null}
        warmId={warmId}
        visit={visit.n}
        open={open !== null && !finished}
        moving={moving}
        vertical={exercise?.vertical ?? false}
        title={exercise?.name ?? ""}
        onFailed={onFailed}
      />
    </div>
  );
}

function DeckBody({
  lang,
  day,
  dayIndex,
  open,
  asks,
  session,
  workouts,
  saved,
  extras,
  failed,
  finished,
  onFinished,
  onMoving,
  onGesture,
  onClose,
}: {
  lang: Lang;
  day: ViewDay;
  dayIndex: number;
  open: boolean;
  asks: readonly ExerciseAsk[];
  session: WorkoutSession;
  workouts: DayWorkouts;
  saved: boolean;
  extras?: DeckExtras;
  failed: ReadonlySet<string>;
  finished: WorkoutLogEntry | null;
  onFinished: (entry: WorkoutLogEntry) => void;
  onMoving: (moving: boolean) => void;
  onGesture: () => void;
  onClose: () => void;
}) {
  const { act, clock, finish } = workouts;
  const [sheet, setSheet] = useState<{ kind: "all" | "finish" } | { kind: "steps"; key: string } | null>(null);
  /** The optional exercise that was just skipped. */
  const [skipped, setSkipped] = useState<number | null>(null);
  const at = session.at;

  const go = useCallback((position: number) => void act(dayIndex, { type: "go", position }), [act, dayIndex]);
  const { ref: pagerRef, onScroll, onTouch } = usePager({ at, count: day.exercises.length, onSwipe: go, onMoving });
  const onAllSteps = useCallback((key: string) => setSheet({ kind: "steps", key }), []);

  const counting = open && session.timer != null && session.timer.since !== null;
  useEffect(() => {
    if (!counting) return;
    const id = window.setInterval(() => {
      const tones = clock(dayIndex);
      if (tones) beep(tones);
    }, TIMER_MS);
    return () => window.clearInterval(id);
  }, [counting, clock, dayIndex]);

  // Back on the days: the count waits.
  useEffect(() => {
    if (!open) act(dayIndex, { type: "leave" });
  }, [open, act, dayIndex]);

  useEffect(() => {
    if (skipped === null) return;
    const id = window.setTimeout(() => setSkipped(null), TOAST_MS);
    return () => window.clearTimeout(id);
  }, [skipped]);

  // The next pictures are on the phone before they are swiped in.
  const ahead = useMemo(
    () => [at - 1, at + 1, at + 2].map((i) => day.exercises[i]?.videoId).filter((id): id is string => Boolean(id)),
    [at, day],
  );
  useEffect(() => {
    if (!open) return;
    for (const id of ahead) new Image().src = youtubeThumb(id);
  }, [ahead, open]);

  // On the window: a button that was just used up (undo, done) takes the focus with it.
  const keys = open && !sheet && !finished;
  const last = day.exercises.length - 1;
  useEffect(() => {
    if (!keys) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowRight" && at < last) go(at + 1);
      else if (event.key === "ArrowLeft" && at > 0) go(at - 1);
      else if (event.key === "Escape") onClose();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [keys, at, last, go, onClose]);

  function skip() {
    const after = act(dayIndex, { type: "skip", position: at });
    setSkipped(at);
    const next = nextPosition(after, asks, at);
    if (next !== null) go(next);
  }

  function undoSkip(position: number) {
    act(dayIndex, { type: "undo", position });
    go(position);
    setSkipped(null);
  }

  function askFinish() {
    // Nothing done: nothing to save, and nothing to ask.
    if (hasTicks(session)) setSheet({ kind: "finish" });
    else {
      finish(dayIndex, false);
      onClose();
    }
  }

  function save(markRest: boolean) {
    setSheet(null);
    const entry = finish(dayIndex, markRest);
    if (entry) onFinished(entry);
    else onClose();
  }


  const steps = sheet?.kind === "steps" ? day.exercises.find((e) => e.key === sheet.key) : undefined;

  return (
    <div className={styles.body}>
      <Backdrop videoId={day.exercises[at]?.videoId ?? null} />

      <div className={styles.content} inert={finished !== null}>
        <header className={styles.bar}>
          <button type="button" onClick={onClose} aria-label={t(lang, "deck.allDays")} className={styles.back} data-twa-back>
            <ChevronLeft aria-hidden strokeWidth={2.4} />
          </button>
          <h1 className={styles.title}>{day.title}</h1>
          <Stopwatch
            lang={lang}
            session={session}
            onToggle={() => {
              if (session.since === null) onGesture();
              act(dayIndex, { type: "stopwatch" });
            }}
          />
          <button type="button" onClick={askFinish} className={styles.finish} data-twa-finish>
            {t(lang, "deck.finish")}
          </button>
        </header>

        <Tiles lang={lang} day={day} asks={asks} session={session} onGo={go} onAll={() => setSheet({ kind: "all" })} />

        <div className={styles.main}>
          <div ref={pagerRef} className={styles.pager} onScroll={onScroll} onPointerDown={onTouch} onWheel={onTouch} data-twa-pager>
            {day.exercises.map((exercise, i) =>
              Math.abs(i - at) <= 1 ? (
                <DeckPage
                  key={exercise.key}
                  lang={lang}
                  exercise={exercise}
                  ask={asks[i]}
                  current={i === at}
                  failed={exercise.videoId !== null && failed.has(exercise.videoId)}
                  onAllSteps={onAllSteps}
                  note={extras?.note?.(exercise, i)}
                  pill={extras?.pill?.(exercise, i)}
                />
              ) : (
                <section key={exercise.key} aria-hidden className={styles.page} />
              ),
            )}
          </div>
          <DeckDock
            lang={lang}
            exercises={day.exercises}
            asks={asks}
            session={session}
            onAct={(input) => act(dayIndex, input)}
            onGo={go}
            onSkip={skip}
            onFinish={askFinish}
            onGesture={onGesture}
          />
        </div>
      </div>

      <div role="status" className={styles.toastSpace}>
        {skipped !== null && !finished && (
          <p className={styles.toast} data-twa-toast>
            {t(lang, "deck.skipped")}
            <button type="button" onClick={() => undoSkip(skipped)}>
              {t(lang, "deck.undo")}
            </button>
          </p>
        )}
      </div>

      {finished && <FinishedScreen lang={lang} entry={finished} log={workouts.log} saved={saved} onBack={onClose} />}

      {sheet?.kind === "all" && (
        <AllExercisesSheet
          lang={lang}
          day={day}
          asks={asks}
          session={session}
          onGo={(position) => {
            setSheet(null);
            go(position);
          }}
          onSet={(position, done) => {
            if (done) onGesture();
            act(dayIndex, { type: "setAll", position, done });
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "finish" && (
        <FinishSheet lang={lang} asks={asks} session={session} onFinish={save} onClose={() => setSheet(null)} />
      )}
      {steps && (
        <Sheet title={steps.name} closeLabel={t(lang, "deck.close")} onClose={() => setSheet(null)}>
          <AllSteps lang={lang} exercise={steps} />
        </Sheet>
      )}
    </div>
  );
}

/** The exercise's picture, small, blurred and enlarged, behind everything: it fades to the next one. */
function Backdrop({ videoId }: { videoId: string | null }) {
  const [pair, setPair] = useState<{ now: string | null; old: string | null }>({ now: videoId, old: null });
  if (pair.now !== videoId) setPair({ now: videoId, old: pair.now });
  return (
    <div aria-hidden className={styles.backdrop}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {pair.old && <img key={`old-${pair.old}`} src={youtubeListThumb(pair.old)} alt="" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {pair.now && <img key={`now-${pair.now}`} src={youtubeListThumb(pair.now)} alt="" data-twa-now />}
    </div>
  );
}
