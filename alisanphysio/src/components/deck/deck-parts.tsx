"use client";

/** The deck's smaller parts: the stopwatch, the row of tiles, the sheets, the end of a workout. */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Ban, Check, List, X } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay } from "@/lib/programme-view";
import { ANSWER_MS } from "@/lib/save-state";
import { localDay, trainingWeek } from "@/lib/week";
import {
  doneCount,
  isComplete,
  marksOf,
  notTicked,
  openAbove,
  readyToFinish,
  stopwatchMs,
  type ExerciseAsk,
  type ExerciseMark,
  type WorkoutInput,
  type WorkoutLogEntry,
  type WorkoutSession,
} from "@/lib/workout";
import type { PainReport } from "@/lib/pain";
import { PainRow } from "@/components/pain/pain-parts";
import { doseLine, formatClock, nameList, partDone } from "@/components/workout/workout-text";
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

/** What the foot of the list offers after a tap on a tick, until the next one. */
type Offer =
  | { kind: "above"; position: number; count: number }
  | { kind: "ticked"; count: number; marks: ExerciseMark[] }
  | { kind: "unticked"; name: string; marks: ExerciseMark[] };

/**
 * Every exercise of the day with its tick: any order is fine, and a whole
 * exercise can be ticked here. It opens at the one on the screen.
 */
export function AllExercisesSheet({
  lang,
  day,
  asks,
  session,
  onGo,
  onAct,
  onFinish,
  onClose,
}: {
  lang: Lang;
  day: ViewDay;
  asks: readonly ExerciseAsk[];
  session: WorkoutSession;
  onGo: (position: number) => void;
  onAct: (input: WorkoutInput) => WorkoutSession;
  /** Everything required is done: the big button leads to the finish sheet. */
  onFinish: () => void;
  onClose: () => void;
}) {
  const [offer, setOffer] = useState<Offer | null>(null);
  const { done, total } = doneCount(session, asks);
  const ready = readyToFinish(session, asks);

  // The Sheet has opened by now (its own effect runs first): the current exercise in the middle.
  const listRef = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const row = listRef.current?.querySelector("[aria-current]");
    const box = row?.closest("[data-twa-scroll]");
    if (!row || !box) return;
    const [r, b] = [row.getBoundingClientRect(), box.getBoundingClientRect()];
    box.scrollTop += r.top - b.top - (b.height - r.height) / 2;
  }, []);

  function tick(position: number) {
    const ticked = isComplete(session, asks, position);
    const marks = marksOf(session, [position]);
    const after = onAct({ type: "setAll", position, done: !ticked });
    const above = ticked ? [] : openAbove(after, asks, position);
    if (ticked) setOffer({ kind: "unticked", name: day.exercises[position].name, marks });
    else setOffer(above.length ? { kind: "above", position, count: above.length } : null);
  }

  function tickAbove(position: number) {
    const marks = marksOf(session, openAbove(session, asks, position));
    onAct({ type: "setAbove", position });
    setOffer({ kind: "ticked", count: marks.length, marks });
  }

  function putBack(marks: ExerciseMark[]) {
    onAct({ type: "putBack", marks });
    setOffer(null);
  }

  const one = offer !== null && offer.kind !== "unticked" && offer.count === 1;
  const words =
    offer &&
    (offer.kind === "unticked"
      ? t(lang, "deck.unticked", { name: offer.name })
      : t(lang, offer.kind === "ticked" ? "deck.ticked" : one ? "deck.aboveOne" : "deck.above", { n: offer.count }));

  return (
    <Sheet
      title={day.title}
      below={<p className="mt-1 text-[15px] text-muted-foreground">{t(lang, "deck.countDone", { n: done, total })}</p>}
      under={
        <div aria-hidden className={styles.listBar}>
          <i style={{ width: `${(done / Math.max(1, total)) * 100}%` }} />
        </div>
      }
      foot={
        <>
          <div role="status">
            {offer && (
              <div key={`${offer.kind}-${words}`} className={styles.offer} data-twa-offer>
                <span>{words}</span>
                <button type="button" onClick={() => (offer.kind === "above" ? tickAbove(offer.position) : putBack(offer.marks))}>
                  {t(lang, offer.kind !== "above" ? "deck.undo" : one ? "deck.tickItToo" : "deck.tickThemToo")}
                </button>
              </div>
            )}
          </div>
          <button type="button" onClick={ready ? onFinish : onClose} className={SHEET_BUTTON_MAIN} data-twa-list-main>
            {t(lang, ready ? "deck.finishWorkout" : "deck.backToWorkout")}
          </button>
        </>
      }
      closeLabel={t(lang, "deck.close")}
      onClose={onClose}
      pull
    >
      <ul ref={listRef} className={styles.list}>
        {day.exercises.map((exercise, i) => {
          const ask = asks[i];
          const ticks = session.ticks[i] ?? 0;
          const full = isComplete(session, asks, i);
          const note = ask.off
            ? t(lang, "adjust.off")
            : session.skipped[i]
              ? t(lang, "deck.skipped")
              : [ticks > 0 && !full ? partDone(lang, ask, ticks) : doseLine(lang, ask), ask.optional && t(lang, "view.optional")]
                  .filter(Boolean)
                  .join(" · ");
          return (
            <li key={exercise.key} aria-current={i === session.at || undefined} data-twa-done={full || undefined} data-twa-row>
              <button type="button" onClick={() => onGo(i)}>
                <span className={styles.rowPicture} data-twa-dim={ask.off || session.skipped[i] || undefined}>
                  <Still videoId={exercise.videoId} vertical={exercise.vertical} lazy />
                </span>
                <span className="min-w-0 flex-1">
                  <b>{exercise.name}</b>
                  <small>{note}</small>
                </span>
              </button>
              <button
                type="button"
                aria-pressed={full}
                aria-label={`${t(lang, "deck.markDone")}: ${exercise.name}`}
                disabled={ask.off}
                onClick={() => tick(i)}
                className={styles.tick}
                data-twa-tick
              >
                <i aria-hidden style={{ "--p": `${(Math.min(ticks, ask.units) / ask.units) * 100}%` } as CSSProperties}>
                  <Check strokeWidth={3.2} />
                </i>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

export type AskedBefore =
  /** Asked after a set of this exercise. */
  | { kind: "ask"; position: number }
  /** Ticked, and what they had before. */
  | { kind: "ticked"; marks: ExerciseMark[] };

/**
 * One small line over the buttons: "Did you do the 5 before this too?". Read
 * politely, without a sound, and in a place of its own.
 */
export function BeforeThis({
  lang,
  asked,
  open,
  onYes,
  onNo,
  onUndo,
}: {
  lang: Lang;
  asked: AskedBefore | null;
  /** How many before it are open right now. */
  open: number;
  onYes: (position: number) => void;
  onNo: () => void;
  onUndo: (marks: ExerciseMark[]) => void;
}) {
  const shown = asked?.kind === "ticked" || (asked?.kind === "ask" && open > 0) ? asked : null;
  return (
    <div role="status" className={styles.before} data-twa-on={shown ? true : undefined} data-twa-before>
      <div>
        {shown?.kind === "ask" && (
          <>
            <span>{t(lang, open === 1 ? "deck.beforeOne" : "deck.before", { n: open })}</span>
            <button type="button" onClick={() => onYes(shown.position)} data-twa-yes>
              {t(lang, open === 1 ? "deck.tickIt" : "deck.tickThem")}
            </button>
            <button type="button" onClick={onNo} aria-label={t(lang, "deck.beforeNo")} data-twa-no>
              <X aria-hidden strokeWidth={2.4} />
            </button>
          </>
        )}
        {shown?.kind === "ticked" && (
          <>
            <span>{t(lang, "deck.ticked", { n: shown.marks.length })}</span>
            <button type="button" onClick={() => onUndo(shown.marks)}>
              {t(lang, "deck.undo")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function FinishSheet({
  lang,
  asks,
  session,
  onFinish,
  onDelete,
  onClose,
}: {
  lang: Lang;
  asks: readonly ExerciseAsk[];
  session: WorkoutSession;
  onFinish: (markRest: boolean) => void;
  /** Begun by mistake: nothing of it is kept. */
  onDelete: () => void;
  onClose: () => void;
}) {
  const [rest, setRest] = useState(false);
  const [sure, setSure] = useState(false);
  const id = useId();
  if (sure) {
    return (
      <Sheet title={t(lang, "deck.deleteSure")} step="delete" closeLabel={t(lang, "deck.close")} onClose={onClose}>
        <p className="text-base leading-relaxed text-muted-foreground">{t(lang, "deck.deleteBody")}</p>
        <div className="mt-3.5 grid gap-2.5">
          <button type="button" onClick={onDelete} className={SHEET_BUTTON_MAIN} data-twa-delete-yes>
            {t(lang, "deck.deleteYes")}
          </button>
          <button type="button" onClick={onClose} className={SHEET_BUTTON_QUIET}>
            {t(lang, "deck.keepGoing")}
          </button>
        </div>
      </Sheet>
    );
  }
  const left = notTicked(session, asks).map((i) => asks[i].name);
  return (
    <Sheet title={t(lang, left.length ? "deck.finishHere" : "deck.allDone")} step="finish" closeLabel={t(lang, "deck.close")} onClose={onClose}>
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
        <button
          type="button"
          onClick={() => setSure(true)}
          className="min-h-11 rounded-xl text-[15px] font-semibold text-muted-foreground underline decoration-border underline-offset-4 focus-visible:outline-2 focus-visible:outline-brand"
          data-twa-delete
        >
          {t(lang, "deck.delete")}
        </button>
      </div>
    </Sheet>
  );
}

/**
 * Where a finished workout is: on its way, on the account, on this phone (it
 * will be sent, or it never goes anywhere), only on the open page, or nowhere.
 */
export type Kept = "sending" | "account" | "waiting" | "phone" | "page" | "nowhere";

/** "Upper body done", the time, this week's days, what was left. */
export function FinishedScreen({
  lang,
  entry,
  log,
  kept,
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
  /** What the line in the workout would say: "Saved" only once the account has it. */
  kept: Kept;
  onBack: () => void;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  const week = useMemo(
    () => trainingWeek(lang, log.map((e) => localDay(e.finishedAt)), localDay(entry.finishedAt)),
    [lang, log, entry.finishedAt],
  );
  // Without an answer for a while it is said to be where it surely is.
  const [late, setLate] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setLate(true), ANSWER_MS);
    return () => window.clearTimeout(id);
  }, []);
  const where = kept === "sending" && late ? "waiting" : kept;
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
          <span role="status" data-twa-kept={where}>
            {t(lang, `deck.kept.${where}`)}
          </span>{" "}
          {left}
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
