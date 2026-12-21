"use client";

/**
 * The deck's bottom bar: previous, the big set button, next. The button's bar
 * has one part per set and fills one per tap; a small undo sits left of it
 * after the first tap. A timed exercise counts inside the same button, with a
 * separate "Done" beside it. After the last set it shows the next exercise's
 * picture and name; the person taps it, nothing moves by itself.
 */
import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Pause, Play, Undo2 } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewExercise } from "@/lib/programme-view";
import {
  DOUBLE_TAP_MS,
  isSettled,
  isTimed,
  nextPosition,
  timerView,
  type ExerciseAsk,
  type WorkoutInput,
  type WorkoutSession,
} from "@/lib/workout";
import { setButtonText } from "@/components/workout/workout-text";
import { unlockBeep } from "./beep";
import Roll from "./roll";
import Still from "./still";
import { useNow } from "./use-now";
import styles from "./deck.module.css";

/** "Done" stays on the button this long before the next exercise takes its place. */
const DONE_MS = 720;

export default function DeckDock({
  lang,
  exercises,
  asks,
  session,
  onAct,
  onGo,
  onSkip,
  onFinish,
  onGesture,
}: {
  lang: Lang;
  exercises: ViewExercise[];
  asks: readonly ExerciseAsk[];
  session: WorkoutSession;
  onAct: (input: WorkoutInput) => void;
  onGo: (position: number) => void;
  onSkip: () => void;
  onFinish: () => void;
  /** Synchronously inside a tap that starts or carries on the workout (the screen stays on). */
  onGesture: () => void;
}) {
  const at = session.at;
  const ask = asks[at];
  const ticks = session.ticks[at] ?? 0;
  const timerHere = session.timer?.position === at ? session.timer : null;
  const now = useNow(timerHere !== null && timerHere.since !== null, 200);
  const tapRef = useRef(0);
  /** The position whose last unit was ticked a moment ago. */
  const [justDone, setJustDone] = useState<number | null>(null);
  const [down, setDown] = useState(false);

  useEffect(() => {
    if (justDone === null) return;
    const id = window.setTimeout(() => setJustDone(null), DONE_MS);
    return () => window.clearTimeout(id);
  }, [justDone]);

  // The timer ticks by itself, the button by hand: both say "Done" for a moment.
  const complete = ticks >= ask.units && !ask.off;
  const [seen, setSeen] = useState({ at, complete });
  if (seen.at !== at || seen.complete !== complete) {
    setSeen({ at, complete });
    setJustDone(seen.at === at && complete ? at : null);
  }

  const settled = isSettled(session, asks, at);
  const done = settled && justDone === at;
  const next = settled ? nextPosition(session, asks, at) : null;
  const card = settled && !done && next !== null;
  const timed = isTimed(ask) && !settled;
  // Before the first interval tick there is no clock yet: the timer's own start stands in.
  const clock = Math.max(now, timerHere?.since ?? 0);
  const timer = timerView(session, asks, at, clock);
  const text = setButtonText(lang, session, asks, at, clock);
  const undo = ticks > 0 || session.skipped[at];
  const skippable = ask.optional && !settled && ticks === 0 && !timerHere;
  const filled = settled ? 1 : (ticks + (timed ? timer.fraction : 0)) / ask.units;

  /** One tap is one set, also when the finger bounces. */
  function guarded(run: () => void) {
    const time = Date.now();
    if (time - tapRef.current < DOUBLE_TAP_MS) return;
    tapRef.current = time;
    run();
  }

  function press() {
    // "Done" is only an answer: one tap too many must not leave the exercise.
    if (done) return;
    guarded(() => {
      if (settled) {
        if (next !== null) onGo(next);
        else onFinish();
        return;
      }
      onGesture();
      setDown(false);
      if (timed) {
        unlockBeep();
        onAct({ type: "timer", position: at });
      } else onAct({ type: "tick", position: at });
    });
  }

  // Under the next exercise's card the button keeps saying "Done", it only fades.
  const said = done || card;
  const Icon = said ? Check : settled ? null : text.icon === "play" ? Play : text.icon === "pause" ? Pause : text.icon ? Check : null;
  const value = said ? t(lang, "deck.done") : settled ? t(lang, "deck.finishWorkout") : text.value;
  const pre = settled ? "" : text.pre;
  const nextExercise = card ? exercises[next] : null;

  return (
    <div className={styles.dock} data-twa-card={card || undefined} data-twa-dock>
      <div className={styles.dockRow}>
        <button
          type="button"
          className={styles.arrow}
          disabled={at === 0}
          onClick={() => onGo(at - 1)}
          aria-label={t(lang, "deck.prev")}
        >
          <ChevronLeft aria-hidden strokeWidth={2.4} />
        </button>

        <div className={styles.sets} data-twa-timed={timed || undefined}>
          <button
            type="button"
            className={styles.undo}
            data-twa-shown={(undo && !(timed && timerHere)) || undefined}
            disabled={!undo || (timed && timerHere !== null)}
            onClick={() => {
              setDown(true);
              onAct({ type: "undo", position: at });
            }}
            aria-label={t(lang, session.skipped[at] ? "deck.undo" : "deck.undoSet")}
          >
            <Undo2 aria-hidden strokeWidth={2.4} />
          </button>

          <button
            type="button"
            className={styles.go}
            onClick={press}
            aria-label={
              nextExercise
                ? `${t(lang, "deck.next")}: ${nextExercise.name}`
                : settled
                  ? value
                  : text.aria
            }
            data-twa-set
          >
            <i
              aria-hidden
              className={styles.fill}
              data-twa-live={timerHere !== null || undefined}
              style={{ transform: `scaleX(${Math.min(1, Math.max(0, filled))})` }}
            />
            {!settled && ask.units > 1 && (
              <span aria-hidden className={styles.marks} data-twa-timed={timed || undefined}>
                {Array.from({ length: ask.units - 1 }, (_, k) => (
                  <b key={k} style={{ left: `${((k + 1) / ask.units) * 100}%` }} />
                ))}
              </span>
            )}
            {timed && ask.highSec > ask.lowSec && (
              <span aria-hidden className={styles.marks} data-twa-timed>
                <b style={{ left: `${((ticks + ask.lowSec / ask.highSec) / ask.units) * 100}%` }} />
              </span>
            )}
            <span aria-hidden className={styles.label} data-twa-timed={timed || undefined}>
              {Icon && <Icon strokeWidth={3} fill={Icon === Check ? "none" : "currentColor"} className={styles.icon} />}
              {pre && <span className={styles.pre}>{pre}</span>}
              <Roll value={value} big={!settled && text.big} down={down} />
            </span>
            {nextExercise && (
              <span aria-hidden className={styles.card}>
                <span className={styles.cardPicture}>
                  <Still videoId={nextExercise.videoId} vertical={nextExercise.vertical} />
                </span>
                <span className={styles.cardText}>
                  <small>{t(lang, "deck.next")}</small>
                  <span>{nextExercise.name}</span>
                </span>
                <ChevronRight strokeWidth={2.6} className={styles.icon} />
              </span>
            )}
          </button>

          <button
            type="button"
            className={styles.done}
            data-twa-shown={timed || undefined}
            data-twa-enough={timer.enough || undefined}
            disabled={!timed}
            onClick={() =>
              guarded(() => {
                onGesture();
                onAct({ type: "tick", position: at });
              })
            }
            aria-label={t(lang, "deck.doneNoTimer")}
          >
            <Check aria-hidden strokeWidth={3} />
            {t(lang, "deck.done")}
          </button>
        </div>

        <button
          type="button"
          className={styles.arrow}
          data-twa-next
          disabled={at === asks.length - 1 || card}
          onClick={() => onGo(at + 1)}
          aria-label={t(lang, "deck.nextExercise")}
        >
          <ChevronRight aria-hidden strokeWidth={2.4} />
        </button>
      </div>

      <button type="button" className={styles.skip} data-twa-shown={skippable || undefined} disabled={!skippable} onClick={onSkip}>
        {t(lang, "deck.skip")}
      </button>
    </div>
  );
}
