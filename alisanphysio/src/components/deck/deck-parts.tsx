"use client";

/** The deck's smaller parts: the stopwatch, the row of tiles, the sheets, the end of a workout. */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Ban, Check, List } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay } from "@/lib/programme-view";
import { localDay, trainingWeek } from "@/lib/week";
import {
  isComplete,
  notTicked,
  stopwatchMs,
  type ExerciseAsk,
  type WorkoutLogEntry,
  type WorkoutSession,
} from "@/lib/workout";
import type { PainReport } from "@/lib/pain";
import { PainRow } from "@/components/pain/pain-parts";
import { doseLine, formatClock, nameList } from "@/components/workout/workout-text";
import Sheet, { SHEET_BUTTON_MAIN, SHEET_BUTTON_QUIET } from "@/components/sheet";
import WeekDots from "@/components/week-dots";
import Still from "./still";
import { useNow } from "./use-now";
import { prefersStill } from "./use-pager";
import styles from "./deck.module.css";

/** "Start" until the first tap or the first ticked set, then the time; a tap pauses and carries on. */
export function Stopwatch({ lang, session, onToggle }: { lang: Lang; session: WorkoutSession; onToggle: () => void }) {
  const running = session.since !== null;
  const now = useNow(running, 500);
  const started = session.startedAt !== null;
  const text = started ? formatClock(stopwatchMs(session, Math.max(now, session.since ?? 0))) : t(lang, "deck.start");
  const what = t(lang, !started ? "deck.watch.start" : running ? "deck.watch.pause" : "deck.watch.resume");
  return (
    <button
      type="button"
      onClick={onToggle}
      className={styles.watch}
      data-twa-running={running || undefined}
      data-twa-paused={(started && !running) || undefined}
      aria-label={started ? `${text}. ${what}` : what}
      data-twa-watch
    >
      <i aria-hidden />
      <span>{text}</span>
    </button>
  );
}

// The tile row's measures; deck.module.css has the same ones.
const TILE = 52;
const TILE_ON = 76;
const TILE_GAP = 8;
const RAIL_PAD = 16;
const ON_MARGIN = 5;

/** One tile per exercise; the current one is larger, framed and in the middle. */
export function Tiles({
  lang,
  day,
  asks,
  session,
  hurts,
  onGo,
  onAll,
}: {
  lang: Lang;
  day: ViewDay;
  asks: readonly ExerciseAsk[];
  session: WorkoutSession;
  /** Per exercise: reported in this workout. */
  hurts: readonly boolean[];
  onGo: (position: number) => void;
  onAll: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const at = session.at;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const middle = RAIL_PAD + at * (TILE + TILE_GAP) + ON_MARGIN + TILE_ON / 2;
    const still = first.current || prefersStill();
    first.current = false;
    el.scrollTo({ left: middle - el.clientWidth / 2, behavior: still ? "instant" : "smooth" });
  }, [at]);

  return (
    <div className={styles.railRow}>
      <div ref={ref} className={styles.rail} role="group" aria-label={t(lang, "deck.all")}>
        {day.exercises.map((exercise, i) => {
          const done = isComplete(session, asks, i);
          return (
            <button
              key={exercise.key}
              type="button"
              onClick={() => onGo(i)}
              aria-current={i === at || undefined}
              aria-label={[
                exercise.name,
                done && t(lang, "deck.done"),
                asks[i].off && t(lang, "adjust.off"),
                hurts[i] && t(lang, "pain.reported"),
              ]
                .filter(Boolean)
                .join(", ")}
              className={styles.tile}
              data-twa-done={done || undefined}
              data-twa-optional={asks[i].optional || undefined}
              data-twa-dim={session.skipped[i] || asks[i].off || undefined}
              data-twa-hurts={hurts[i] || undefined}
              data-twa-tile
            >
              <Still videoId={exercise.videoId} vertical={exercise.vertical} />
              {done && (
                <span aria-hidden className={styles.tileCheck}>
                  <Check strokeWidth={3.4} />
                </span>
              )}
              {asks[i].off && (
                <span aria-hidden className={styles.tileOff}>
                  <Ban strokeWidth={2.4} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <button type="button" onClick={onAll} className={styles.all} aria-label={t(lang, "deck.all")}>
        <List aria-hidden strokeWidth={2.2} />
      </button>
    </div>
  );
}

/** Every exercise of the day with its tick: any order is fine, and a whole exercise can be ticked here. */
export function AllExercisesSheet({
  lang,
  day,
  asks,
  session,
  onGo,
  onSet,
  onClose,
}: {
  lang: Lang;
  day: ViewDay;
  asks: readonly ExerciseAsk[];
  session: WorkoutSession;
  onGo: (position: number) => void;
  onSet: (position: number, done: boolean) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={day.title} closeLabel={t(lang, "deck.close")} onClose={onClose}>
      <ul>
        {day.exercises.map((exercise, i) => {
          const ask = asks[i];
          const done = isComplete(session, asks, i);
          const note = ask.off
            ? t(lang, "adjust.off")
            : session.skipped[i]
              ? t(lang, "deck.skipped")
              : ask.optional
                ? `${doseLine(lang, ask)} · ${t(lang, "view.optional")}`
                : doseLine(lang, ask);
          return (
            <li key={exercise.key} className="flex items-center gap-3 border-t border-border">
              <button
                type="button"
                onClick={() => onGo(i)}
                className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-brand"
              >
                <span className={styles.rowPicture} data-twa-dim={ask.off || session.skipped[i] || undefined}>
                  <Still videoId={exercise.videoId} vertical={exercise.vertical} lazy />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">{exercise.name}</span>
                  <span className="block text-sm text-muted-foreground">{note}</span>
                </span>
              </button>
              <button
                type="button"
                aria-pressed={done}
                aria-label={`${t(lang, "deck.markDone")}: ${exercise.name}`}
                disabled={ask.off}
                onClick={() => onSet(i, !done)}
                className="grid size-12 flex-none place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-brand disabled:invisible"
              >
                <span
                  aria-hidden
                  className={`grid size-7 place-items-center rounded-full border-2 transition ${
                    done ? "border-play-badge bg-play-badge text-play-badge-fg" : "border-subtle-foreground text-transparent"
                  }`}
                >
                  <Check strokeWidth={3.2} className="size-[17px]" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

export function FinishSheet({
  lang,
  asks,
  session,
  onFinish,
  onClose,
}: {
  lang: Lang;
  asks: readonly ExerciseAsk[];
  session: WorkoutSession;
  onFinish: (markRest: boolean) => void;
  onClose: () => void;
}) {
  const [rest, setRest] = useState(false);
  const id = useId();
  const left = notTicked(session, asks).map((i) => asks[i].name);
  return (
    <Sheet title={t(lang, left.length ? "deck.finishHere" : "deck.allDone")} closeLabel={t(lang, "deck.close")} onClose={onClose}>
      <p className="text-base leading-relaxed text-muted-foreground">
        {left.length ? t(lang, "deck.notTicked", { names: nameList(lang, left) }) : t(lang, "deck.allTicked")}
      </p>
      {left.length > 0 && (
        <label htmlFor={id} className="mt-2.5 flex min-h-12 items-center gap-3 font-semibold text-foreground">
          <input
            id={id}
            type="checkbox"
            checked={rest}
            onChange={(event) => setRest(event.target.checked)}
            className="size-6 flex-none accent-[var(--brand)]"
          />
          {t(lang, "deck.markRest")}
        </label>
      )}
      <div className="mt-3.5 grid gap-2.5">
        <button type="button" onClick={() => onFinish(rest)} className={SHEET_BUTTON_MAIN}>
          {t(lang, "deck.finishSave")}
        </button>
        <button type="button" onClick={onClose} className={SHEET_BUTTON_QUIET}>
          {t(lang, "deck.keepGoing")}
        </button>
      </div>
    </Sheet>
  );
}

/** "Upper body done", the time, this week's days, what was left. */
export function FinishedScreen({
  lang,
  entry,
  log,
  saved,
  pain,
  onWords,
  onBack,
}: {
  lang: Lang;
  entry: WorkoutLogEntry;
  log: readonly WorkoutLogEntry[];
  /** What hurt in this workout. */
  pain: readonly PainReport[];
  onWords: (report: PainReport) => void;
  /** False in the staff preview: nothing was kept. */
  saved: boolean;
  onBack: () => void;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  const week = useMemo(
    () => trainingWeek(lang, log.map((e) => localDay(e.finishedAt)), localDay(entry.finishedAt)),
    [lang, log, entry.finishedAt],
  );
  const count = t(lang, week.workouts <= 1 ? "week.first" : "week.nth", { n: week.workouts });
  const left = entry.leftOut.length
    ? t(lang, "deck.notTickedToday", { names: nameList(lang, entry.leftOut) })
    : t(lang, "deck.allTicked");
  return (
    <div className={styles.finished} data-twa-finished>
      <div className={styles.finishedBox}>
        <h2 ref={ref} tabIndex={-1}>
          {t(lang, "deck.dayDone", { day: entry.dayTitle })}
        </h2>
        <p className={styles.finishedTime}>{formatClock((entry.seconds ?? 0) * 1000)}</p>
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 font-semibold text-foreground">
          <WeekDots dots={week.dots} label={count} />
          <span>{count}</span>
        </div>
        <p className="mb-5 text-[17px] leading-[1.45] text-foreground">
          {t(lang, saved ? "deck.saved" : "deck.previewOnly")} {left}
        </p>
        {pain.map((report) => (
          <PainRow key={report.id} lang={lang} report={report} onOpen={() => onWords(report)} />
        ))}
        <button type="button" onClick={onBack} className={SHEET_BUTTON_MAIN}>
          {t(lang, "deck.backToDays")}
        </button>
      </div>
    </div>
  );
}
