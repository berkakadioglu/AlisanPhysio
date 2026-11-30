/**
 * Workout mode, INSIDE the programme list (components/programme-view): the
 * pure logic. What one exercise asks for (its units), the session reducer
 * (ticks, the open row, the Up next card, the ring timer, skipped optional
 * rows), progress, the finish entry for the log, the 12 h auto-close and the
 * localStorage formats. No React, no DOM, no clock: every action carries its
 * own `now`, so the Node tests drive it with fixed timestamps.
 *
 * Positions, never ids: an exercise is its 0-based position in the day (the
 * database ids change on every Save), and a stored session is only reused for
 * the same exercise names in the same order (dayFingerprint).
 *
 * The flow only ever moves DOWN the list by itself (nextForward). A required
 * row left above is offered as a link on the Up next card (leftoverAbove),
 * never opened by itself.
 *
 * The Up next countdown keeps the time it already spent: the UI pauses it
 * while the card is less than half on screen or the page is hidden, and
 * resumes it later (pauseUpNext / resumeUpNext). Scrolling never stops it;
 * only a hold does (Not yet, How to do it, the Finish panel) or an untick.
 */
import { coachingContent, type CoachingContent, type CoachingSection } from "@/lib/coaching-blocks";
import { parseDose, type ParsedDose } from "@/lib/dose";
import { inlineToPlain, type RichBlock } from "@/lib/rich-text";

// ---------------------------------------------------------------------------
// What one exercise asks for

export interface WorkoutExerciseInput {
  name: string;
  sets: number | null;
  reps: string | null;
  instructions: string | null;
}

export type DoseKind = ParsedDose["kind"];

export interface ExerciseAsk {
  name: string;
  /** Sets to do; null, 0 or less counts as one. */
  sets: number;
  kind: DoseKind;
  dose: ParsedDose;
  /** "each side" in the text. */
  side: boolean;
  /** Timer rounds inside one set: 2 for a timed "each side", else 1. */
  timedSides: 1 | 2;
  /** Tick boxes: sets × timedSides (a reps "each side" is ONE unit per set). */
  units: number;
  /** The reps ("8-12") for reps / reps_hold, the time amount ("30-45") for time, else null. Plain hyphen. */
  amount: string | null;
  /** The time unit of a timed dose. */
  unit: "sec" | "min" | null;
  /** Timer bounds in seconds (0 when not timed). */
  lowSec: number;
  highSec: number;
  /** The hold of a reps + hold dose ("3-5") and its unit. */
  hold: string | null;
  holdUnit: "sec" | "min" | null;
  /** The text of a free dose ("" when there is none). */
  free: string;
  /** The coaching text says the exercise is optional. */
  optional: boolean;
}

const toSec = (value: number, unit: "sec" | "min") => (unit === "min" ? value * 60 : value);

export function exerciseAsk(exercise: WorkoutExerciseInput): ExerciseAsk {
  const dose = parseDose(exercise.reps);
  const sets = exercise.sets != null && Number.isFinite(exercise.sets) && exercise.sets >= 1 ? Math.floor(exercise.sets) : 1;
  const timed = dose.kind === "time";
  const timedSides = timed && dose.side ? 2 : 1;
  return {
    name: exercise.name,
    sets,
    kind: dose.kind,
    dose,
    side: dose.side,
    timedSides,
    units: sets * timedSides,
    amount: dose.kind === "reps" || dose.kind === "reps_hold" ? dose.reps : timed ? dose.time : null,
    unit: timed ? dose.unit : null,
    lowSec: timed ? toSec(dose.low, dose.unit) : 0,
    highSec: timed ? toSec(dose.high, dose.unit) : 0,
    hold: dose.kind === "reps_hold" ? dose.hold : null,
    holdUnit: dose.kind === "reps_hold" ? dose.holdUnit : null,
    free: dose.kind === "free" ? dose.text : "",
    optional: coachingContent(exercise.instructions).optional,
  };
}

/**
 * How the tick buttons are laid out: one "Mark as done" (one unit, also a
 * timed row without sides and one set), "Set 1".."Set N", "First side" /
 * "Other side" (a timed each side, one set), or one line per set with First
 * side / Other side (a timed each side with sets).
 */
export type TickLayout = "single" | "sets" | "sides" | "set-sides";

export function tickLayout(ask: ExerciseAsk): TickLayout {
  if (ask.units <= 1) return "single";
  if (ask.timedSides === 2) return ask.sets > 1 ? "set-sides" : "sides";
  return "sets";
}

/** Grid columns for `count` boxes in one block: 4 as a 2 × 2 grid, otherwise up to 3 per line. */
export const tickColumns = (count: number): number => (count === 4 ? 2 : Math.max(1, Math.min(count, 3)));

// ---------------------------------------------------------------------------
// The coaching text in the open row

export interface WorkoutCoaching {
  /** The Goal, shown plain and muted (empty when there is none). */
  goal: RichBlock[];
  /** "Tempo · <text>" as one plain line, or null. */
  tempo: string | null;
  /**
   * "How to do it": everything else, WITHOUT the goal, the tempo and the
   * Sets × Reps part (the row's sets / reps are the truth; the text's
   * "Sets × Reps" can disagree with them).
   */
  howTo: CoachingContent;
}

const blocksToPlain = (blocks: RichBlock[]): string =>
  blocks
    .flatMap((b) => (b.type === "paragraph" ? b.lines : b.items))
    .map((line) => inlineToPlain(line.inline).trim())
    .filter(Boolean)
    .join(" ");

export function workoutCoaching(instructions: string | null | undefined): WorkoutCoaching {
  const content = coachingContent(instructions);
  const goal: RichBlock[] = [];
  let tempo: string | null = null;
  const sections: CoachingSection[] = [];
  const takeTempo = (blocks: RichBlock[]) => {
    const text = blocksToPlain(blocks);
    if (text && tempo === null) tempo = text;
  };
  for (const section of content.sections) {
    if (section.kind === "goal") {
      goal.push(...section.part.blocks);
    } else if (section.kind === "pair") {
      for (const part of section.parts) if (part.key === "tempo") takeTempo(part.blocks);
    } else if (section.kind === "labeled" && (section.part.key === "tempo" || section.part.key === "sets_reps")) {
      if (section.part.key === "tempo") takeTempo(section.part.blocks);
    } else {
      sections.push(section);
    }
  }
  return { goal, tempo, howTo: { optional: content.optional, sections } };
}

// ---------------------------------------------------------------------------
// Session

/**
 * The ring timer of ONE timed row: running while `since` is set; elapsed =
 * baseMs + (now - since). `targetTicked`: the lower bound was reached and its
 * unit ticked; the timer now runs the extra time up to the upper bound.
 */
export interface WorkoutTimer {
  position: number;
  baseMs: number;
  since: number | null;
  targetTicked: boolean;
}

/**
 * The Up next card, shown inside the row `from` once it is fully ticked. Its
 * 5 s countdown has spent `spentMs` before `since` and runs from `since` on
 * (null: paused, the card is off screen or the page hidden). `held`: stopped
 * for good (Not yet, How to do it, the Finish panel, an untick).
 */
export interface UpNextState {
  from: number;
  spentMs: number;
  since: number | null;
  held: boolean;
}

export interface WorkoutSession {
  startedAt: number;
  /** The last tick or untick (Start until the first one). The minutes and the 12 h auto-close use it. */
  lastTickAt: number;
  /** Ticked units per position, 0..units. */
  ticks: number[];
  /** Optional rows skipped today ("Skipped today: <name> · Undo"). */
  hidden: boolean[];
  /** Optional rows the client does today ("Do it", or ticked). */
  accepted: boolean[];
  /** The one open row, or none. */
  open: number | null;
  upNext: UpNextState | null;
  timer: WorkoutTimer | null;
  /** Set by Finish (or the last Up next): the caller writes the log entry and drops the session. */
  finishedAt: number | null;
}

export type WorkoutAction =
  /** A tick box of a row (box = 0-based). */
  | { type: "tick"; position: number; box: number; now: number }
  /** Open a row (by hand, "Go back to", the strip's button), or close every row (null). */
  | { type: "open"; position: number | null; now: number }
  /** The card's "Not yet", "How to do it" opened or the Finish panel opened: the countdown stops for good. */
  | { type: "hold"; now: number }
  /** The card went below half on screen, or the page was hidden: the countdown pauses (its time is kept). */
  | { type: "pauseUpNext"; now: number }
  /** The card is back (half on screen, page visible): the countdown resumes where it was. */
  | { type: "resumeUpNext"; now: number }
  /**
   * The circle of a collapsed row: an unfinished row gets all its units (an
   * unanswered optional counts as "Do it"), a complete one loses all its
   * ticks. The row does not open, no card shows, nothing scrolls.
   */
  | { type: "quickTick"; position: number; now: number }
  /** The card's Next exercise / Finish and save, or the end of its countdown. */
  | { type: "next"; now: number }
  /** "Skip today" on an optional row (its own link, or the card's button). */
  | { type: "skipOptional"; position: number; now: number }
  /** "Undo" on a skipped row. */
  | { type: "unhide"; position: number; now: number }
  /** The card's "Do it" on an optional row below. */
  | { type: "acceptOptional"; position: number; now: number }
  /** A tap on a row's ring timer: start, pause, resume, or stop in the extra time. */
  | { type: "ring"; position: number; now: number }
  /** Time passes: the timer ticks at its lower bound and stops at its upper bound. */
  | { type: "clock"; now: number }
  /** The strip's Finish (or Finish and save on its panel). */
  | { type: "finish"; now: number };

export const UP_NEXT_MS = 5000;
/** The UI ignores a second tap on the tick buttons within this time. */
export const DOUBLE_TAP_MS = 600;
/** A running workout whose last tick is older than this is closed on the next load. */
export const WORKOUT_AUTO_CLOSE_MS = 12 * 60 * 60 * 1000;

export function newSession(asks: readonly ExerciseAsk[], now: number): WorkoutSession {
  const n = asks.length;
  return {
    startedAt: now,
    lastTickAt: now,
    ticks: Array.from({ length: n }, () => 0),
    hidden: Array.from({ length: n }, () => false),
    accepted: Array.from({ length: n }, () => false),
    open: n > 0 ? 0 : null,
    upNext: null,
    timer: null,
    finishedAt: null,
  };
}

const inRange = (asks: readonly ExerciseAsk[], position: number) =>
  Number.isInteger(position) && position >= 0 && position < asks.length;

export const isComplete = (s: WorkoutSession, asks: readonly ExerciseAsk[], i: number): boolean =>
  (s.ticks[i] ?? 0) >= (asks[i]?.units ?? 1);

/** Counts for progress, Finish and the log: not hidden, and not optional unless accepted. */
export const isRequired = (s: WorkoutSession, asks: readonly ExerciseAsk[], i: number): boolean =>
  !s.hidden[i] && (!asks[i]?.optional || s.accepted[i]);

/** An optional row the client has not answered (not accepted, not hidden). */
const unanswered = (s: WorkoutSession, asks: readonly ExerciseAsk[], i: number) =>
  Boolean(asks[i]?.optional) && !s.accepted[i] && !s.hidden[i];

/**
 * The first row BELOW `from` that is not hidden and not complete. An optional
 * row the client has not answered counts (the Up next card asks). Never wraps
 * upwards.
 */
export function nextForward(s: WorkoutSession, asks: readonly ExerciseAsk[], from: number): number | null {
  for (let j = Math.max(-1, from) + 1; j < asks.length; j++) {
    if (s.hidden[j] || isComplete(s, asks, j)) continue;
    return j;
  }
  return null;
}

/** The first required, unfinished row ABOVE `from` (offered as a link, never opened by itself). */
export function leftoverAbove(s: WorkoutSession, asks: readonly ExerciseAsk[], from: number): number | null {
  for (let j = 0; j < Math.min(from, asks.length); j++) {
    if (isRequired(s, asks, j) && !isComplete(s, asks, j)) return j;
  }
  return null;
}

export function allRequiredTicked(s: WorkoutSession, asks: readonly ExerciseAsk[]): boolean {
  return asks.every((_, i) => !isRequired(s, asks, i) || isComplete(s, asks, i));
}

/** The required rows not fully ticked, in list order (the Finish panel's "Also mark the other N as done"). */
export function unfinishedRequired(s: WorkoutSession, asks: readonly ExerciseAsk[]): number[] {
  return asks.map((_, i) => i).filter((i) => isRequired(s, asks, i) && !isComplete(s, asks, i));
}

export const hasTicks = (s: WorkoutSession): boolean => s.ticks.some((n) => n > 0);

/** The thin line under the strip: ticked units of the required rows over all their units. */
export function progressFraction(s: WorkoutSession, asks: readonly ExerciseAsk[]): number {
  let all = 0;
  let got = 0;
  asks.forEach((ask, i) => {
    if (!isRequired(s, asks, i)) return;
    all += ask.units;
    got += Math.min(s.ticks[i] ?? 0, ask.units);
  });
  return all ? got / all : 0;
}

/** "<Day> · N min" in the strip: whole minutes since Start, at least one. */
export const elapsedMinutes = (s: WorkoutSession, now: number): number =>
  Math.max(1, Math.round((now - s.startedAt) / 60_000));

/**
 * The row the strip's button goes to: the open one, else the first required
 * unfinished row from the top, else the first unanswered optional one, else
 * none (everything is done).
 */
export function currentPosition(s: WorkoutSession, asks: readonly ExerciseAsk[]): number | null {
  if (s.open !== null) return s.open;
  for (let j = 0; j < asks.length; j++) if (isRequired(s, asks, j) && !isComplete(s, asks, j)) return j;
  for (let j = 0; j < asks.length; j++) if (unanswered(s, asks, j) && !isComplete(s, asks, j)) return j;
  return null;
}

// --- the Up next card -------------------------------------------------------

export type UpNextKind = "next" | "optional-next" | "last-done" | "leftover";

export interface UpNextView {
  kind: UpNextKind;
  /** The row the card shows in (fully ticked). */
  from: number;
  /** The row below it shows (next / optional-next), else null. */
  target: number | null;
  /** The row above to go back to (leftover), else null. */
  leftover: number | null;
  /** Only "next" and "last-done" count down and then move on / finish. */
  counts: boolean;
}

/** The card of the open row, or null (no card, or its row is not the open one). */
export function upNextView(s: WorkoutSession, asks: readonly ExerciseAsk[]): UpNextView | null {
  const up = s.upNext;
  if (!up || up.from !== s.open) return null;
  const target = nextForward(s, asks, up.from);
  if (target !== null) {
    const optional = unanswered(s, asks, target);
    return { kind: optional ? "optional-next" : "next", from: up.from, target, leftover: null, counts: !optional };
  }
  const leftover = leftoverAbove(s, asks, up.from);
  if (leftover !== null) return { kind: "leftover", from: up.from, target: null, leftover, counts: false };
  return { kind: "last-done", from: up.from, target: null, leftover: null, counts: true };
}

/** The countdown time a card has spent at `now` (0..UP_NEXT_MS); 0 without a card. */
export function upNextSpent(up: UpNextState | null, now: number): number {
  if (!up) return 0;
  const running = up.since === null ? 0 : Math.max(0, now - up.since);
  return Math.min(UP_NEXT_MS, Math.max(0, up.spentMs + running));
}

/** How far the Next exercise button is filled (0..1). A held card, optional-next and leftover do not fill; a paused one keeps its fill. */
export function upNextFraction(s: WorkoutSession, asks: readonly ExerciseAsk[], now: number): number {
  const up = s.upNext;
  if (!up || up.held || !upNextView(s, asks)?.counts) return 0;
  return upNextSpent(up, now) / UP_NEXT_MS;
}

/** The countdown ran out: move on (next) or finish (last-done). The UI skips this with reduced motion. */
export function upNextDue(s: WorkoutSession, asks: readonly ExerciseAsk[], now: number): boolean {
  if (!s.upNext || s.upNext.held || s.finishedAt !== null) return false;
  const view = upNextView(s, asks);
  return Boolean(view?.counts) && upNextSpent(s.upNext, now) >= UP_NEXT_MS;
}

// --- the ring timer ---------------------------------------------------------

const lowMsOf = (ask: ExerciseAsk) => Math.max(0, ask.lowSec) * 1000;
/** A reversed range reads as its lower bound only; a fixed time ("20 sec") has no extra time. */
const highMsOf = (ask: ExerciseAsk) => Math.max(lowMsOf(ask), ask.highSec * 1000);

const elapsedOf = (timer: WorkoutTimer, now: number) =>
  Math.max(0, timer.baseMs + (timer.since === null ? 0 : Math.max(0, now - timer.since)));

export type TimerPhase = "idle" | "running" | "paused" | "extra" | "done";

export interface TimerState {
  /** idle = armed (one tap starts it), extra = past the lower bound (big check, "+0:05"), done = the row is complete. */
  phase: TimerPhase;
  /** Left until the lower bound. */
  remainingMs: number;
  /** Past the lower bound (the "+0:05"). */
  extraMs: number;
  /** The ring: 0 to 1 while counting down, then full. */
  fraction: number;
}

/** What a timed row's ring shows at `now`. */
export function timerState(s: WorkoutSession, asks: readonly ExerciseAsk[], position: number, now: number): TimerState {
  const ask = asks[position];
  const lowMs = ask ? lowMsOf(ask) : 0;
  const timer = s.timer && s.timer.position === position ? s.timer : null;
  if (!timer) {
    if (isComplete(s, asks, position)) return { phase: "done", remainingMs: 0, extraMs: 0, fraction: 1 };
    return { phase: "idle", remainingMs: lowMs, extraMs: 0, fraction: 0 };
  }
  const elapsed = Math.min(ask ? highMsOf(ask) : 0, elapsedOf(timer, now));
  if (timer.targetTicked) return { phase: "extra", remainingMs: 0, extraMs: Math.max(0, elapsed - lowMs), fraction: 1 };
  const counted = Math.min(lowMs, elapsed);
  return {
    phase: timer.since === null ? "paused" : "running",
    remainingMs: lowMs - counted,
    extraMs: 0,
    fraction: lowMs > 0 ? counted / lowMs : 1,
  };
}

/** The unit a timed row's ring is on: which side (0 first, 1 other) of which set (1-based). */
export function timedUnit(s: WorkoutSession, asks: readonly ExerciseAsk[], position: number): { side: 0 | 1; set: number } {
  const ask = asks[position];
  const timer = s.timer && s.timer.position === position ? s.timer : null;
  const units = ask?.units ?? 1;
  const unit = Math.min(units - 1, Math.max(0, (s.ticks[position] ?? 0) - (timer?.targetTicked ? 1 : 0)));
  const sides = ask?.timedSides ?? 1;
  return { side: (sides === 2 ? unit % 2 : 0) as 0 | 1, set: Math.floor(unit / sides) + 1 };
}

// --- the reducer -------------------------------------------------------------

const withAt = <T>(list: readonly T[], index: number, value: T): T[] => list.map((v, i) => (i === index ? value : v));

/** A fresh, running countdown for the card in row `from`. */
const freshCard = (from: number, now: number): UpNextState => ({ from, spentMs: 0, since: now, held: false });

/** The card for a row that just got complete (only the open row shows one). */
const cardFor = (s: WorkoutSession, position: number, now: number): UpNextState | null =>
  position === s.open ? freshCard(position, now) : s.upNext;

/** The card stops for good (a hold, an untick in another row). */
const holdCard = (s: WorkoutSession): WorkoutSession =>
  s.upNext && !s.upNext.held ? { ...s, upNext: { ...s.upNext, held: true } } : s;

/**
 * The card started counting only now (the optional row below was ticked from
 * its circle, say): its countdown starts from zero, running or paused as it was.
 */
function recount(prev: WorkoutSession, out: WorkoutSession, asks: readonly ExerciseAsk[], now: number): WorkoutSession {
  const up = out.upNext;
  if (out === prev || !up || up.held || !prev.upNext || prev.upNext.from !== up.from) return out;
  if (upNextView(prev, asks)?.counts || !upNextView(out, asks)?.counts) return out;
  return { ...out, upNext: { ...up, spentMs: 0, since: up.since === null ? null : now } };
}

/** One unit of `position` ticked (by the timer or by hand) at `at`. */
function addTick(s: WorkoutSession, asks: readonly ExerciseAsk[], position: number, at: number): WorkoutSession {
  const ask = asks[position];
  return {
    ...s,
    ticks: withAt(s.ticks, position, Math.min(ask.units, s.ticks[position] + 1)),
    accepted: ask.optional ? withAt(s.accepted, position, true) : s.accepted,
    lastTickAt: Math.max(s.lastTickAt, at),
  };
}

/** The timer stopped (by itself at the upper bound, or a tap in the extra time). */
function stopTimer(s: WorkoutSession, asks: readonly ExerciseAsk[], now: number): WorkoutSession {
  const position = s.timer?.position;
  if (position === undefined) return s;
  const next = { ...s, timer: null };
  return isComplete(next, asks, position) ? { ...next, upNext: cardFor(next, position, now) } : next;
}

/**
 * Let time pass up to `now`: a running timer ticks one unit at its lower
 * bound (at that exact moment) and stops at its upper bound (a fixed time
 * stops right at the tick). Returns the same object when nothing happens.
 */
function settle(s: WorkoutSession, asks: readonly ExerciseAsk[], now: number): WorkoutSession {
  const timer = s.timer;
  if (!timer || timer.since === null) return s;
  const ask = asks[timer.position];
  if (!ask || ask.kind !== "time") return { ...s, timer: null };
  const lowMs = lowMsOf(ask);
  const highMs = highMsOf(ask);
  const elapsed = elapsedOf(timer, now);
  let out = s;
  if (!timer.targetTicked && elapsed >= lowMs) {
    out = addTick(out, asks, timer.position, timer.since + Math.max(0, lowMs - timer.baseMs));
    if (elapsed < highMs) return { ...out, timer: { ...timer, targetTicked: true } };
    return stopTimer(out, asks, now);
  }
  if (timer.targetTicked && elapsed >= highMs) return stopTimer(out, asks, now);
  return out;
}

/** Leaving the timer's row: a countdown pauses (kept), the extra time stops. */
function leaveTimer(s: WorkoutSession, asks: readonly ExerciseAsk[], position: number | null, now: number): WorkoutSession {
  const timer = s.timer;
  if (!timer || timer.position === position) return s;
  if (timer.targetTicked) return { ...s, timer: null };
  if (timer.since === null) return s;
  const ask = asks[timer.position];
  const baseMs = Math.min(ask ? lowMsOf(ask) : 0, elapsedOf(timer, now));
  return { ...s, timer: { ...timer, baseMs, since: null } };
}

/** Open `position` (or none): the card goes unless it is that row's, the timer of another row pauses or stops. */
function openRow(s: WorkoutSession, asks: readonly ExerciseAsk[], position: number | null, now: number): WorkoutSession {
  const left = leaveTimer(s, asks, position, now);
  return {
    ...left,
    open: position,
    upNext: left.upNext && left.upNext.from === position ? left.upNext : null,
  };
}

/**
 * The reducer. Actions that change nothing (out of range, not allowed) return
 * the SAME object (no re-render, nothing to save). A finished session takes no
 * more actions. Every action first lets the timer catch up to its `now`.
 */
export function workoutStep(session: WorkoutSession, action: WorkoutAction, asks: readonly ExerciseAsk[]): WorkoutSession {
  if (session.finishedAt !== null || asks.length === 0) return session;
  return recount(session, reduce(session, action, asks), asks, action.now);
}

function reduce(session: WorkoutSession, action: WorkoutAction, asks: readonly ExerciseAsk[]): WorkoutSession {
  const now = action.now;
  const s = settle(session, asks, now);

  switch (action.type) {
    case "clock":
      return s;

    case "tick": {
      const { position, box } = action;
      if (!inRange(asks, position) || s.hidden[position]) return s;
      const ask = asks[position];
      if (!Number.isInteger(box) || box < 0 || box >= ask.units) return s;
      const before = s.ticks[position];
      // An unticked box k ticks up to it; a ticked box takes ONE tick away.
      const after = box < before ? before - 1 : box + 1;
      if (after === before) return s;
      let out: WorkoutSession = {
        ...s,
        ticks: withAt(s.ticks, position, after),
        accepted: ask.optional && after > 0 ? withAt(s.accepted, position, true) : s.accepted,
        lastTickAt: Math.max(s.lastTickAt, now),
        timer: s.timer?.position === position ? null : s.timer,
      };
      if (after < ask.units) {
        if (out.upNext?.from === position) out = { ...out, upNext: null };
        // An untick in another row stops the card's countdown for good.
        else if (after < before) out = holdCard(out);
      } else if (before < ask.units) {
        out = { ...out, upNext: cardFor(out, position, now) };
      }
      return out;
    }

    case "quickTick": {
      const { position } = action;
      if (!inRange(asks, position) || s.hidden[position] || position === s.open) return s;
      const ask = asks[position];
      const timer = s.timer?.position === position ? null : s.timer;
      const lastTickAt = Math.max(s.lastTickAt, now);
      if (isComplete(s, asks, position)) {
        // Undo: no ticks; an optional row is unanswered again (it no longer counts). An untick: the card holds.
        return holdCard({
          ...s,
          ticks: withAt(s.ticks, position, 0),
          accepted: ask.optional ? withAt(s.accepted, position, false) : s.accepted,
          lastTickAt,
          timer,
        });
      }
      return {
        ...s,
        ticks: withAt(s.ticks, position, ask.units),
        accepted: ask.optional ? withAt(s.accepted, position, true) : s.accepted,
        lastTickAt,
        timer,
      };
    }

    case "open": {
      const { position } = action;
      if (position !== null && !inRange(asks, position)) return s;
      if (position === s.open) return s;
      return openRow(s, asks, position, now);
    }

    case "hold":
      return holdCard(s);

    case "pauseUpNext": {
      const up = s.upNext;
      if (!up || up.held || up.since === null) return s;
      return { ...s, upNext: { ...up, spentMs: upNextSpent(up, now), since: null } };
    }

    case "resumeUpNext": {
      const up = s.upNext;
      if (!up || up.held || up.since !== null) return s;
      return { ...s, upNext: { ...up, since: now } };
    }

    case "next": {
      const up = s.upNext;
      if (!up || up.from !== s.open) return s;
      const target = nextForward(s, asks, up.from);
      if (target === null) return { ...s, upNext: null, timer: null, finishedAt: now };
      return openRow({ ...s, upNext: null }, asks, target, now);
    }

    case "skipOptional": {
      const { position } = action;
      if (!inRange(asks, position) || !asks[position].optional || s.hidden[position]) return s;
      const out: WorkoutSession = {
        ...s,
        hidden: withAt(s.hidden, position, true),
        timer: s.timer?.position === position ? null : s.timer,
      };
      // Its own "Skip today" link: the next row below opens (or none).
      if (position === s.open) return { ...out, open: nextForward(out, asks, position), upNext: null };
      // The card's "Skip today": the card stays and counts down again for what comes next.
      if (out.upNext) return { ...out, upNext: freshCard(out.upNext.from, now) };
      return out;
    }

    case "unhide": {
      const { position } = action;
      if (!inRange(asks, position) || !s.hidden[position]) return s;
      return { ...s, hidden: withAt(s.hidden, position, false) };
    }

    case "acceptOptional": {
      const { position } = action;
      if (!inRange(asks, position) || !asks[position].optional || s.hidden[position]) return s;
      return openRow({ ...s, accepted: withAt(s.accepted, position, true), upNext: null }, asks, position, now);
    }

    case "ring": {
      const { position } = action;
      if (!inRange(asks, position) || s.hidden[position] || asks[position].kind !== "time") return s;
      const timer = s.timer;
      if (!timer || timer.position !== position) {
        if (isComplete(s, asks, position)) return s;
        return { ...s, timer: { position, baseMs: 0, since: now, targetTicked: false } };
      }
      if (timer.targetTicked) return stopTimer(s, asks, now);
      if (timer.since !== null) {
        const baseMs = Math.min(lowMsOf(asks[position]), elapsedOf(timer, now));
        return { ...s, timer: { ...timer, baseMs, since: null } };
      }
      return { ...s, timer: { ...timer, since: now } };
    }

    case "finish":
      return { ...s, upNext: null, finishedAt: now };

    default:
      return s;
  }
}

/** A running workout whose last tick is more than 12 h old: closed on the next load. */
export const isStale = (s: WorkoutSession, now: number): boolean => now - s.lastTickAt > WORKOUT_AUTO_CLOSE_MS;

// ---------------------------------------------------------------------------
// The log (kept on the phone; round 3 uploads these entries as they are)

export interface WorkoutLogEntry {
  /** 1-based day number in the program. */
  dayNumber: number;
  dayTitle: string;
  finishedAt: number;
  /** lastTickAt - startedAt, rounded, at least one; null for a single-exercise day ("Mark as done today"). */
  minutes: number | null;
  /** Required rows really ticked (fully) / all required rows. */
  done: number;
  total: number;
  /** Required rows not ticked but marked done by the Finish panel's "Also mark the other N as done" (0 by default). */
  marked: number;
  /** The names of the required rows left unfinished (and not marked), in list order. */
  leftOut: string[];
}

/**
 * The log entry for a finished (or auto-closed) workout; null when nothing
 * was ticked and nothing marked (just reset). `markRest`: the Finish panel's
 * checkbox, the unfinished required rows count as marked, not left out
 * (`done` stays the rows really ticked; minutes still end at the last tick).
 */
export function finishEntry(
  s: WorkoutSession,
  asks: readonly ExerciseAsk[],
  { dayNumber, dayTitle }: { dayNumber: number; dayTitle: string },
  finishedAt: number,
  { markRest = false }: { markRest?: boolean } = {},
): WorkoutLogEntry | null {
  const counted = asks.map((_, i) => i).filter((i) => isRequired(s, asks, i));
  const done = counted.filter((i) => isComplete(s, asks, i));
  const rest = counted.filter((i) => !isComplete(s, asks, i));
  const marked = markRest ? rest.length : 0;
  if (!hasTicks(s) && marked === 0) return null;
  return {
    dayNumber,
    dayTitle,
    finishedAt,
    minutes: Math.max(1, Math.round((s.lastTickAt - s.startedAt) / 60_000)),
    done: done.length,
    total: counted.length,
    marked,
    leftOut: markRest ? [] : rest.map((i) => asks[i].name),
  };
}

/** "Mark as done today" on a day with one exercise: an entry without minutes. */
export function singleDoneEntry({ dayNumber, dayTitle }: { dayNumber: number; dayTitle: string }, now: number): WorkoutLogEntry {
  return { dayNumber, dayTitle, finishedAt: now, minutes: null, done: 1, total: 1, marked: 0, leftOut: [] };
}

export const WORKOUT_LOG_MAX = 30;

/**
 * The log with `entry` added, newest first by finishedAt (an auto-closed old
 * workout lands below newer entries), at most 30 entries.
 */
export function addLogEntry(log: readonly WorkoutLogEntry[], entry: WorkoutLogEntry): WorkoutLogEntry[] {
  return [entry, ...log].sort((a, b) => b.finishedAt - a.finishedAt).slice(0, WORKOUT_LOG_MAX);
}

const sameEntry = (a: WorkoutLogEntry, b: WorkoutLogEntry) =>
  a.dayNumber === b.dayNumber && a.finishedAt === b.finishedAt && a.dayTitle === b.dayTitle;

/** The log without `entry` (a single-exercise day's tick taken back). */
export function removeLogEntry(log: readonly WorkoutLogEntry[], entry: WorkoutLogEntry): WorkoutLogEntry[] {
  const index = log.findIndex((e) => sameEntry(e, entry));
  return index < 0 ? [...log] : log.filter((_, i) => i !== index);
}

/** The newest entry for a day ("Last done <weekday> · N min"), or null. */
export const lastEntryFor = (log: readonly WorkoutLogEntry[], dayNumber: number): WorkoutLogEntry | null =>
  log.find((e) => e.dayNumber === dayNumber) ?? null;

const isInt = (v: unknown, min = 0): v is number => typeof v === "number" && Number.isInteger(v) && v >= min;
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

function asLogEntry(v: unknown): WorkoutLogEntry | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (!isInt(o.dayNumber, 1) || typeof o.dayTitle !== "string" || !isTime(o.finishedAt)) return null;
  if (!(o.minutes === null || isInt(o.minutes, 0)) || !isInt(o.done) || !isInt(o.total) || o.done > o.total) return null;
  // Added in round 1c without a new key: an older entry has none (0).
  const marked = o.marked === undefined ? 0 : o.marked;
  if (!isInt(marked) || o.done + marked > o.total) return null;
  if (!Array.isArray(o.leftOut) || !o.leftOut.every((n) => typeof n === "string")) return null;
  return {
    dayNumber: o.dayNumber,
    dayTitle: o.dayTitle,
    finishedAt: o.finishedAt,
    minutes: o.minutes as number | null,
    done: o.done,
    total: o.total,
    marked,
    leftOut: [...(o.leftOut as string[])],
  };
}

export function serializeLog(log: readonly WorkoutLogEntry[]): string {
  return JSON.stringify(
    log.map(({ dayNumber, dayTitle, finishedAt, minutes, done, total, marked, leftOut }) => ({
      dayNumber,
      dayTitle,
      finishedAt,
      minutes,
      done,
      total,
      marked,
      leftOut,
    })),
  );
}

/** The stored log; broken data gives [], broken entries are dropped. Never throws. */
export function parseLog(raw: string | null | undefined): WorkoutLogEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(asLogEntry)
      .filter((e): e is WorkoutLogEntry => e !== null)
      .slice(0, WORKOUT_LOG_MAX);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Storage (localStorage on the client's own phone; nothing goes to the server)

export const WORKOUT_STORAGE_VERSION = 2;
/** Round 1's overlay sessions: ignored and removed. */
export const LEGACY_WORKOUT_PREFIX = "twa-workout:v1:";

/** twa-workout:v2:<scope>:<dayNumber> (scope = program id, or a hash of the link token). */
export function workoutStorageKey(scope: string, dayNumber: number): string {
  return `twa-workout:v${WORKOUT_STORAGE_VERSION}:${scope}:${dayNumber}`;
}

/** twa-workout-log:v1:<scope>: the program's finished workouts, newest first (`marked` was added without a new key). */
export function workoutLogKey(scope: string): string {
  return `twa-workout-log:v1:${scope}`;
}

/** FNV-1a, 32 bit, as 8 hex characters. */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let k = 0; k < text.length; k++) {
    h ^= text.charCodeAt(k);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** The day's exercise names in order (never ids: they change on every Save). */
export function dayFingerprint(names: readonly string[]): string {
  return `${names.length}-${fnv1a(JSON.stringify(names))}`;
}

export function serializeSession(s: WorkoutSession, fingerprint: string): string {
  return JSON.stringify({
    v: WORKOUT_STORAGE_VERSION,
    fp: fingerprint,
    startedAt: s.startedAt,
    lastTickAt: s.lastTickAt,
    ticks: s.ticks,
    hidden: s.hidden,
    accepted: s.accepted,
    open: s.open,
    upNext: s.upNext,
    timer: s.timer,
    finishedAt: s.finishedAt,
  });
}

/**
 * A stored session, or null when it can't be used: unparsable, another
 * version, another day (fingerprint), a broken shape, or finished. Ticks are
 * clamped to today's units (Alişan may have lowered the sets); a timer on a
 * row that is no longer timed is dropped; the Up next card comes back HELD (a
 * reload never moves on by itself; a card stored before round 1c, with its
 * startedAt, reads the same). Age is the caller's business (isStale).
 * Never throws.
 */
export function parseStoredSession(
  raw: string | null | undefined,
  fingerprint: string,
  asks: readonly ExerciseAsk[],
): WorkoutSession | null {
  if (!raw) return null;
  let o: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    o = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  const n = asks.length;
  if (o.v !== WORKOUT_STORAGE_VERSION || o.fp !== fingerprint || n === 0) return null;
  if (!isTime(o.startedAt) || !isTime(o.lastTickAt) || o.finishedAt !== null) return null;
  const { ticks, hidden, accepted } = o;
  if (!Array.isArray(ticks) || ticks.length !== n || !ticks.every((t) => isInt(t))) return null;
  if (!Array.isArray(hidden) || hidden.length !== n || !hidden.every((b) => typeof b === "boolean")) return null;
  if (!Array.isArray(accepted) || accepted.length !== n || !accepted.every((b) => typeof b === "boolean")) return null;
  if (!(o.open === null || (isInt(o.open) && o.open < n))) return null;
  const open = o.open as number | null;

  let upNext: UpNextState | null = null;
  if (o.upNext !== null && o.upNext !== undefined) {
    const u = o.upNext as Record<string, unknown>;
    if (typeof u !== "object" || !isInt(u.from) || u.from >= n) return null;
    if (!(isTime(u.spentMs) || isTime(u.startedAt))) return null;
    const spentMs = isTime(u.spentMs) ? Math.min(UP_NEXT_MS, u.spentMs) : 0;
    upNext = u.from === open ? { from: u.from, spentMs, since: null, held: true } : null;
  }

  let timer: WorkoutTimer | null = null;
  if (o.timer !== null && o.timer !== undefined) {
    const t = o.timer as Record<string, unknown>;
    if (typeof t !== "object" || !isInt(t.position) || t.position >= n || !isTime(t.baseMs)) return null;
    if (!(t.since === null || isTime(t.since)) || typeof t.targetTicked !== "boolean") return null;
    timer =
      asks[t.position].kind === "time"
        ? { position: t.position, baseMs: t.baseMs, since: t.since as number | null, targetTicked: t.targetTicked }
        : null;
  }

  return {
    startedAt: o.startedAt,
    lastTickAt: Math.max(o.startedAt, o.lastTickAt),
    ticks: (ticks as number[]).map((t, i) => Math.min(t, asks[i].units)),
    hidden: [...(hidden as boolean[])],
    accepted: [...(accepted as boolean[])],
    open,
    upNext,
    timer,
    finishedAt: null,
  };
}
