/**
 * The workout deck (components/deck): the pure logic. What one exercise asks
 * for (its units), the session of one day (stopwatch, ticks, skipped optional
 * exercises, the timer), where "next" goes, the record of a finished workout,
 * the 12 h auto-close and the localStorage formats. No React, no DOM, no
 * clock: every action carries its own `now`, so the Node tests drive it with
 * fixed timestamps.
 *
 * Positions, never ids: an exercise is its 0-based position in the day (the
 * database ids change on every Save), and a stored session is only reused for
 * the same exercise names in the same order (dayFingerprint).
 */
import { coachingContent, type CoachingContent, type CoachingSection } from "@/lib/coaching-blocks";
import { parseDose, SIDE_ANY, type ParsedDose } from "@/lib/dose";
import { exerciseKey } from "@/lib/exercise-key";
import { inlineToPlain, type RichBlock } from "@/lib/rich-text";
import { textDose, writtenDose } from "@/lib/text-dose";

// ---------------------------------------------------------------------------
// What one exercise asks for

export interface WorkoutExerciseInput {
  name: string;
  sets: number | null;
  reps: string | null;
  instructions: string | null;
  libraryId?: string | null;
  /** Skipped by Alişan: stays visible, takes no ticks, is never missing. */
  off?: boolean;
}

export type DoseKind = ParsedDose["kind"];

export interface ExerciseAsk {
  name: string;
  /** The record key: library id, or the normalised name. */
  key: string;
  /** Sets to do; null, 0 or less counts as one. */
  sets: number;
  kind: DoseKind;
  dose: ParsedDose;
  /** "each side" in the text, and not in the middle of a free one, which says it itself. */
  side: boolean;
  /** Timer rounds inside one set: 2 for a timed "each side", else 1. */
  timedSides: 1 | 2;
  /** Parts of the set button: sets × timedSides (a reps "each side" is ONE unit per set). */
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
  /** Skipped by Alişan. */
  off: boolean;
}

/** What a record needs of an exercise. Kept with a running workout too: Alişan may change the day meanwhile. */
export type RecordAsk = Pick<ExerciseAsk, "key" | "name" | "units" | "optional" | "off"> & Partial<Pick<ExerciseAsk, "timedSides">>;

const toSec = (value: number, unit: "sec" | "min") => (unit === "min" ? value * 60 : value);

/**
 * The row's own sets and reps are the truth. Only a row with neither takes the
 * dose its coaching text states in a "Sets × Reps" part (lib/text-dose): read
 * when it is clear, else word for word, because the page leaves that part out.
 */
export function exerciseAsk(exercise: WorkoutExerciseInput): ExerciseAsk {
  const empty = exercise.sets == null && !exercise.reps?.trim();
  const fromText = empty ? textDose(exercise.instructions) : null;
  const written = empty && !fromText ? writtenDose(exercise.instructions) : null;
  const dose: ParsedDose = fromText ? fromText.dose : written ? { kind: "free", text: written, side: false } : parseDose(exercise.reps);
  const given = fromText ? fromText.sets : exercise.sets;
  const sets = given != null && Number.isFinite(given) && given >= 1 ? Math.floor(given) : 1;
  const timed = dose.kind === "time" && dose.high > 0;
  const timedSides = timed && dose.side ? 2 : 1;
  return {
    name: exercise.name,
    key: exerciseKey(exercise.libraryId, exercise.name),
    sets,
    kind: dose.kind,
    dose,
    side: dose.side && !(dose.kind === "free" && SIDE_ANY.test(dose.text)),
    timedSides,
    units: sets * timedSides,
    amount: dose.kind === "reps" || dose.kind === "reps_hold" ? dose.reps : dose.kind === "time" ? dose.time : null,
    unit: dose.kind === "time" ? dose.unit : null,
    lowSec: dose.kind === "time" ? toSec(dose.low, dose.unit) : 0,
    highSec: dose.kind === "time" ? Math.max(toSec(dose.low, dose.unit), toSec(dose.high, dose.unit)) : 0,
    hold: dose.kind === "reps_hold" ? dose.hold : null,
    holdUnit: dose.kind === "reps_hold" ? dose.holdUnit : null,
    free: dose.kind === "free" ? dose.text : "",
    optional: coachingContent(exercise.instructions).optional,
    off: Boolean(exercise.off),
  };
}

/** The exercise has a timer (a hold inside a rep dose is not one). */
export const isTimed = (ask: Pick<ExerciseAsk, "kind" | "highSec"> | undefined): boolean => ask?.kind === "time" && ask.highSec > 0;

/** One unit ("Mark as done"), "Set 1".."Set N", left / right side, or sides inside sets. */
export type TickLayout = "single" | "sets" | "sides" | "set-sides";

export function tickLayout(ask: ExerciseAsk): TickLayout {
  if (ask.units <= 1) return "single";
  if (ask.timedSides === 2) return ask.sets > 1 ? "set-sides" : "sides";
  return "sets";
}

// ---------------------------------------------------------------------------
// The coaching text on an exercise's page

export interface WorkoutCoaching {
  /** The Goal, shown as the short purpose line (empty when there is none). */
  goal: RichBlock[];
  /** The tempo as one plain line, or null. */
  tempo: string | null;
  /**
   * Everything else, WITHOUT the goal, the tempo and the Sets × Reps part (the
   * row's sets / reps are the truth; the text's "Sets × Reps" can disagree).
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

/** The cues shown on the page itself; the rest is behind "All steps". */
export const CUES_ON_PAGE = 3;

export interface PageCoaching {
  goal: RichBlock[];
  tempo: string | null;
  /** What the page shows of the how-to: the first cues, or the whole text when it has no cue list. */
  shown: CoachingSection[];
  /** There is more than `shown`: the page offers "All steps". */
  more: boolean;
  /** The whole how-to, for the sheet. */
  all: CoachingSection[];
}

/**
 * The short version on the exercise's page: the purpose, the tempo and the
 * first three cues. A text without a cue list is shown whole (it is what
 * Alişan wrote, and nothing says which part of it could wait).
 */
export function pageCoaching(instructions: string | null | undefined): PageCoaching {
  const { goal, tempo, howTo } = workoutCoaching(instructions);
  const all = howTo.sections;
  const cues = all.find((s): s is Extract<CoachingSection, { kind: "cues" }> => s.kind === "cues");
  if (!cues) return { goal, tempo, shown: all, more: false, all };
  let left = CUES_ON_PAGE;
  let cut = false;
  const blocks: RichBlock[] = [];
  for (const block of cues.part.blocks) {
    if (left <= 0) {
      cut = true;
      break;
    }
    if (block.type === "paragraph") {
      blocks.push(block);
      left -= 1;
      continue;
    }
    const items = block.items.slice(0, left);
    if (items.length < block.items.length) cut = true;
    left -= items.length;
    blocks.push({ ...block, items });
  }
  return { goal, tempo, shown: [{ kind: "cues", part: { ...cues.part, blocks } }], more: cut || all.length > 1, all };
}

// ---------------------------------------------------------------------------
// Session

/** Time to get into position before the count, and between the two sides. */
export const PREP_MS = 5000;
/** The set button ignores a second tap within this time (a double tap is one set). */
export const DOUBLE_TAP_MS = 400;
/** A running workout whose last tick is older than this is closed on the next load. */
export const WORKOUT_AUTO_CLOSE_MS = 12 * 60 * 60 * 1000;
/** Finished this long after the last tick: the time stops at that tick (the phone was forgotten). */
export const FORGOTTEN_MS = 15 * 60 * 1000;

/**
 * The timer of ONE exercise, counting its current unit. `prep`: the 5 seconds
 * to get into position (never paused); `run`: the count itself, paused while
 * `since` is null. Elapsed = baseMs + (now - since).
 */
export interface WorkoutTimer {
  position: number;
  phase: "prep" | "run";
  baseMs: number;
  since: number | null;
}

export interface WorkoutSession {
  /** The id its record will have, given with the first tick: two tabs that write it down write the same one. */
  id: string | null;
  /** The first tap on the stopwatch or the first tick; null = only looking so far. */
  startedAt: number | null;
  /** The stopwatch: baseMs + (now - since) while it runs. */
  baseMs: number;
  since: number | null;
  /** The last tick or untick, else the start, or the first skip before it. The auto-close uses it. */
  lastTickAt: number | null;
  /**
   * The last thing that was done: a tick, an undo, a skip, the stopwatch. Not
   * a swipe. It only ever grows, whatever the phone's clock does: of two copies
   * of this workout the one with the later change counts (lib/workout-keep).
   */
  changedAt: number | null;
  /** Ticked units per position, 0..units. */
  ticks: number[];
  /** Skipped today: optional ones, and any that hurt. */
  skipped: boolean[];
  /** The exercise on the screen. */
  at: number;
  timer: WorkoutTimer | null;
  /** "Did you do the ones before this too?" was asked: once per workout, also after a reload. */
  asked: boolean;
  /** Set by Finish: the caller writes the record and drops the session. */
  finishedAt: number | null;
}

export type WorkoutAction =
  /** The set button, "Mark as done", or a timed exercise's "Done": one more unit. */
  | { type: "tick"; position: number; now: number }
  /** The small undo: one unit less, or a skipped exercise back. */
  | { type: "undo"; position: number; now: number }
  /** The check in the list of all exercises: everything ticked, or nothing. */
  | { type: "setAll"; position: number; done: boolean; now: number }
  /** "Tick them too" in the list: the open ones above (openAbove), all at once. */
  | { type: "setAbove"; position: number; now: number }
  /** "Undo" in the list: these exercises are exactly what they were (marksOf). */
  | { type: "putBack"; marks: readonly ExerciseMark[]; now: number }
  /** The question about the ones before was asked, or (false) its reason was taken back before an answer. */
  | { type: "asked"; asked: boolean; now: number }
  /** Another exercise on the screen. */
  | { type: "go"; position: number; now: number }
  /** "Skip this exercise" on an optional one, or on any that hurts. */
  | { type: "skip"; position: number; now: number; hurts?: boolean }
  /** The big button of a timed exercise: start, start now, pause, resume. */
  | { type: "timer"; position: number; now: number }
  /** The stopwatch: start, pause, resume. */
  | { type: "stopwatch"; now: number }
  /** Time passes: the prep turns into the count, the count ticks its unit. */
  | { type: "clock"; now: number }
  /** Back to the days: a running count waits, paused; the stopwatch goes on. */
  | { type: "leave"; now: number }
  /** Finish and save, with "Mark the rest as done too" or without. */
  | { type: "finish"; markRest: boolean; now: number };

/** What one exercise had: to bring it back after a tap in the list. */
export interface ExerciseMark {
  position: number;
  ticks: number;
  skipped: boolean;
}

/** An action as the screens send it; its time is added where it is applied. */
export type WorkoutInput = WorkoutAction extends infer A ? (A extends { now: number } ? Omit<A, "now"> : never) : never;

export function newSession(asks: readonly ExerciseAsk[], at = 0): WorkoutSession {
  return {
    id: null,
    startedAt: null,
    baseMs: 0,
    since: null,
    lastTickAt: null,
    changedAt: null,
    ticks: asks.map(() => 0),
    skipped: asks.map(() => false),
    at: Math.min(Math.max(0, at), Math.max(0, asks.length - 1)),
    timer: null,
    asked: false,
    finishedAt: null,
  };
}

const inRange = (asks: readonly ExerciseAsk[], position: number) =>
  Number.isInteger(position) && position >= 0 && position < asks.length;

export const isStarted = (s: WorkoutSession): boolean => s.startedAt !== null;
export const hasTicks = (s: WorkoutSession): boolean => s.ticks.some((n) => n > 0);
/** Started, or an exercise was skipped: there is something to keep. */
export const worthKeeping = (s: WorkoutSession): boolean => isStarted(s) || s.skipped.some(Boolean);
/**
 * What takes the place of a workout the client deleted: nothing was done, and
 * that is its latest state. Another phone, or the account, that still has the
 * old one lets go of it, because the later change counts (lib/workout-keep).
 */
export const deletedSession = (s: WorkoutSession, now: number): WorkoutSession => ({
  ...s,
  startedAt: null,
  baseMs: 0,
  since: null,
  lastTickAt: null,
  changedAt: Math.max(now, (s.changedAt ?? 0) + 1),
  ticks: s.ticks.map(() => 0),
  skipped: s.skipped.map(() => false),
  timer: null,
  asked: false,
});

/** Everything that was ticked is unticked again: nothing of it needs a copy. */
export const isEmptied = (s: WorkoutSession): boolean => !hasTicks(s) && !s.skipped.some(Boolean) && s.lastTickAt !== s.startedAt;

export const isComplete = (s: WorkoutSession, asks: readonly Pick<RecordAsk, "units">[], i: number): boolean =>
  (s.ticks[i] ?? 0) >= (asks[i]?.units ?? 1);

/** Must be done today: not optional, not skipped by Alişan. */
export const isRequired = (asks: readonly RecordAsk[], i: number): boolean => !asks[i]?.optional && !asks[i]?.off;

type Counted = Pick<ExerciseAsk, "units"> & Partial<Pick<ExerciseAsk, "timedSides">>;

/**
 * Ticks that were made while the exercise was counted as `from`, counted as
 * `to`: a set that was one tick is two when each side has its own timer now,
 * and the other way round. Never more than there is to do.
 *
 * `from` without its sides was kept before 25 December 2026. Until then "20 sec
 * hold each side" was misread as reps, one tick per set: that is what half as
 * many units means.
 */
export function ticksAs(ticks: number, from: Counted, to: Counted): number {
  const sidesTo = to.timedSides ?? 1;
  const sidesFrom = from.timedSides ?? (sidesTo === 2 && from.units * 2 !== to.units ? 2 : 1);
  if (to.timedSides === undefined || sidesFrom === sidesTo) return Math.min(ticks, to.units);
  return Math.min(to.units, Math.ceil(ticks / sidesFrom) * sidesTo);
}

/** Nothing left to do here: ticked, skipped by the client or skipped by Alişan. */
export const isSettled = (s: WorkoutSession, asks: readonly RecordAsk[], i: number): boolean =>
  Boolean(asks[i]?.off) || Boolean(s.skipped[i]) || isComplete(s, asks, i);

/** Still open today: required, not fully ticked, and not left out because it hurt. In order. */
export const notTicked = (s: WorkoutSession, asks: readonly RecordAsk[]): number[] =>
  asks.map((_, i) => i).filter((i) => isRequired(asks, i) && !s.skipped[i] && !isComplete(s, asks, i));

/** The open ones above an exercise in the list. Optional ones and those that were skipped, by whomever, are not missing. */
export const openAbove = (s: WorkoutSession, asks: readonly RecordAsk[], position: number): number[] =>
  notTicked(s, asks).filter((i) => i < position);

export const marksOf = (s: WorkoutSession, positions: readonly number[]): ExerciseMark[] =>
  positions.map((position) => ({ position, ticks: s.ticks[position] ?? 0, skipped: Boolean(s.skipped[position]) }));

/** "12 of 23 exercises done": every exercise of the day but those Alişan skipped. */
export function doneCount(s: WorkoutSession, asks: readonly RecordAsk[]): { done: number; total: number } {
  const counted = asks.map((_, i) => i).filter((i) => !asks[i].off);
  return { done: counted.filter((i) => isComplete(s, asks, i)).length, total: counted.length };
}

/** Something was done and nothing required is left: the list offers Finish. */
export const readyToFinish = (s: WorkoutSession, asks: readonly RecordAsk[]): boolean => hasTicks(s) && notTicked(s, asks).length === 0;

/**
 * Where the set button leads once `from` is settled: the first unsettled
 * exercise below it (an optional one too), else the first required one left
 * above, else null (offer Finish).
 */
export function nextPosition(s: WorkoutSession, asks: readonly RecordAsk[], from: number): number | null {
  for (let j = from + 1; j < asks.length; j++) if (!isSettled(s, asks, j)) return j;
  for (let j = 0; j < Math.min(from, asks.length); j++) {
    if (isRequired(asks, j) && !isSettled(s, asks, j)) return j;
  }
  return null;
}

// --- the stopwatch ----------------------------------------------------------

export const stopwatchMs = (s: WorkoutSession, now: number): number =>
  s.baseMs + (s.since === null ? 0 : Math.max(0, now - s.since));

/** Any tick starts the stopwatch, also a paused one. */
function running(s: WorkoutSession, now: number): WorkoutSession {
  if (s.since !== null) return s;
  if (s.startedAt === null) return { ...s, startedAt: now, since: now, lastTickAt: now };
  return { ...s, since: now, lastTickAt: s.lastTickAt ?? now };
}

/** When a workout ended: now, or at its last tick when the phone was forgotten after it (a Sunday evening finished on Monday). */
export const endedAt = (s: WorkoutSession, now: number): number =>
  s.lastTickAt !== null && now - s.lastTickAt > FORGOTTEN_MS ? s.lastTickAt : now;

/** The seconds a finished workout took (see FORGOTTEN_MS), at least one. */
export function workoutSeconds(s: WorkoutSession, finishedAt: number): number {
  return Math.max(1, Math.round(stopwatchMs(s, endedAt(s, finishedAt)) / 1000));
}

// --- the timer --------------------------------------------------------------

const elapsedOf = (timer: WorkoutTimer, now: number) =>
  timer.baseMs + (timer.since === null ? 0 : Math.max(0, now - timer.since));

export interface TimerView {
  /** idle = one tap starts it; prep = "Left side in 4"; run / paused = counting. */
  phase: "idle" | "prep" | "run" | "paused";
  /** Left of the prep, or of the count. */
  leftMs: number;
  /** How far the current unit is filled, 0..1. */
  fraction: number;
  /** The lower bound of a range is reached: "Done" lights up. */
  enough: boolean;
}

export function timerView(s: WorkoutSession, asks: readonly ExerciseAsk[], position: number, now: number): TimerView {
  const highMs = (asks[position]?.highSec ?? 0) * 1000;
  const timer = s.timer?.position === position ? s.timer : null;
  if (!timer) return { phase: "idle", leftMs: highMs, fraction: 0, enough: false };
  const elapsed = elapsedOf(timer, now);
  if (timer.phase === "prep") return { phase: "prep", leftMs: Math.max(0, PREP_MS - elapsed), fraction: 0, enough: false };
  return {
    phase: timer.since === null ? "paused" : "run",
    leftMs: Math.max(0, highMs - elapsed),
    fraction: highMs > 0 ? Math.min(1, elapsed / highMs) : 0,
    enough: elapsed >= (asks[position]?.lowSec ?? 0) * 1000,
  };
}

/** The unit a position is on: which side (0 left, 1 right) of which set (1-based). */
export function currentUnit(s: WorkoutSession, asks: readonly ExerciseAsk[], position: number): { side: 0 | 1; set: number } {
  const ask = asks[position];
  const unit = Math.min((ask?.units ?? 1) - 1, Math.max(0, s.ticks[position] ?? 0));
  const sides = ask?.timedSides ?? 1;
  return { side: (sides === 2 ? unit % 2 : 0) as 0 | 1, set: Math.floor(unit / sides) + 1 };
}

// --- the reducer ------------------------------------------------------------

const withAt = <T>(list: readonly T[], index: number, value: T): T[] => list.map((v, i) => (i === index ? value : v));

/** `position` has `count` ticks from now on; its timer and its "skipped" are gone. */
function setTicks(s: WorkoutSession, position: number, count: number, at: number): WorkoutSession {
  return {
    ...s,
    ticks: withAt(s.ticks, position, count),
    skipped: s.skipped[position] ? withAt(s.skipped, position, false) : s.skipped,
    timer: s.timer?.position === position ? null : s.timer,
    lastTickAt: Math.max(s.lastTickAt ?? at, at),
  };
}

/**
 * Let time pass up to `now`. The prep turns into the count; the count ticks
 * its unit at the exact moment it ends, and after a first side the other one
 * gets ready by itself. The clock decides, not the page: after a while with the
 * phone locked both sides are where they would be with the screen on. Returns
 * the same object when nothing happens.
 */
function settle(s: WorkoutSession, asks: readonly ExerciseAsk[], now: number): WorkoutSession {
  const timer = s.timer;
  if (!timer || timer.since === null) return s;
  const ask = asks[timer.position];
  if (!isTimed(ask)) return { ...s, timer: null };
  const elapsed = elapsedOf(timer, now);
  if (timer.phase === "prep") {
    if (elapsed < PREP_MS) return s;
    const since = timer.since + Math.max(0, PREP_MS - timer.baseMs);
    return settle({ ...s, timer: { position: timer.position, phase: "run", baseMs: 0, since } }, asks, now);
  }
  const highMs = ask.highSec * 1000;
  if (elapsed < highMs) return s;
  const endedAt = timer.since + Math.max(0, highMs - timer.baseMs);
  const count = Math.min(ask.units, s.ticks[timer.position] + 1);
  const out = setTicks(s, timer.position, count, endedAt);
  const otherSide = ask.timedSides === 2 && count % 2 === 1;
  return otherSide ? settle({ ...out, timer: { position: timer.position, phase: "prep", baseMs: 0, since: endedAt } }, asks, now) : out;
}

/** Leaving the timer's exercise: the count is kept, paused; the prep is dropped. */
function leaveTimer(s: WorkoutSession, position: number, now: number): WorkoutSession {
  const timer = s.timer;
  if (!timer || timer.position === position) return s;
  if (timer.phase === "prep") return { ...s, timer: null };
  if (timer.since === null) return s;
  return { ...s, timer: { ...timer, baseMs: elapsedOf(timer, now), since: null } };
}

/**
 * The reducer. Actions that change nothing (out of range, not allowed) return
 * the SAME object (no re-render, nothing to save). A finished session takes no
 * more actions. Every action first lets the timer catch up to its `now`.
 */
export function workoutStep(session: WorkoutSession, action: WorkoutAction, asks: readonly ExerciseAsk[]): WorkoutSession {
  const next = step(session, action, asks);
  const did = (["ticks", "skipped", "startedAt", "baseMs", "since"] as const).some((key) => next[key] !== session[key]);
  return did ? { ...next, changedAt: Math.max(action.now, (session.changedAt ?? 0) + 1) } : next;
}

function step(session: WorkoutSession, action: WorkoutAction, asks: readonly ExerciseAsk[]): WorkoutSession {
  if (session.finishedAt !== null || asks.length === 0) return session;
  const now = action.now;
  const s = settle(session, asks, now);

  switch (action.type) {
    case "clock":
      return s;

    case "leave":
      return leaveTimer(s, -1, now);

    case "tick": {
      const { position } = action;
      if (!inRange(asks, position) || asks[position].off || isComplete(s, asks, position)) return s;
      return setTicks(running(s, now), position, s.ticks[position] + 1, now);
    }

    case "undo": {
      const { position } = action;
      if (!inRange(asks, position)) return s;
      if (s.skipped[position]) return { ...s, skipped: withAt(s.skipped, position, false) };
      if (s.ticks[position] <= 0) return s;
      return setTicks(s, position, s.ticks[position] - 1, now);
    }

    case "setAll": {
      const { position, done } = action;
      if (!inRange(asks, position) || asks[position].off) return s;
      const count = done ? asks[position].units : 0;
      if (s.ticks[position] === count && !s.skipped[position]) return s;
      return setTicks(done ? running(s, now) : s, position, count, now);
    }

    case "setAbove": {
      const open = openAbove(s, asks, action.position);
      return open.length ? open.reduce((next, i) => setTicks(next, i, asks[i].units, now), running(s, now)) : s;
    }

    case "putBack": {
      const marks = action.marks.filter(({ position, ticks, skipped }) => {
        if (!inRange(asks, position) || asks[position].off || ticks < 0 || ticks > asks[position].units) return false;
        return s.ticks[position] !== ticks || s.skipped[position] !== skipped;
      });
      if (marks.length === 0) return s;
      const back = marks.reduce((next, { position, ticks }) => setTicks(next, position, ticks, now), s);
      return { ...back, skipped: back.skipped.map((v, i) => marks.find((m) => m.position === i)?.skipped ?? v) };
    }

    case "asked":
      return s.asked === action.asked ? s : { ...s, asked: action.asked };

    case "go": {
      const { position } = action;
      if (!inRange(asks, position) || position === s.at) return s;
      return { ...leaveTimer(s, position, now), at: position };
    }

    case "skip": {
      const { position } = action;
      if (!inRange(asks, position) || asks[position].off || !(asks[position].optional || action.hurts)) return s;
      if (s.skipped[position] || isComplete(s, asks, position)) return s;
      const timer = s.timer?.position === position ? null : s.timer;
      return { ...s, skipped: withAt(s.skipped, position, true), timer, lastTickAt: s.lastTickAt ?? now };
    }

    case "timer": {
      const { position } = action;
      if (!inRange(asks, position) || !isTimed(asks[position]) || asks[position].off) return s;
      const timer = s.timer?.position === position ? s.timer : null;
      if (!timer) {
        if (isComplete(s, asks, position)) return s;
        const skipped = s.skipped[position] ? withAt(s.skipped, position, false) : s.skipped;
        return { ...running(s, now), skipped, timer: { position, phase: "prep", baseMs: 0, since: now } };
      }
      if (timer.phase === "prep") return { ...s, timer: { position, phase: "run", baseMs: 0, since: now } };
      if (timer.since !== null) return { ...s, timer: { ...timer, baseMs: elapsedOf(timer, now), since: null } };
      return { ...running(s, now), timer: { ...timer, since: now } };
    }

    case "stopwatch":
      return s.since === null ? running(s, now) : { ...s, baseMs: stopwatchMs(s, now), since: null };

    case "finish": {
      const ticks = action.markRest
        ? s.ticks.map((n, i) => (isRequired(asks, i) && !s.skipped[i] ? asks[i].units : n))
        : s.ticks;
      return { ...s, ticks, timer: null, finishedAt: now };
    }

    default:
      return s;
  }
}

/** Nothing was ticked, or skipped, for more than 12 h: closed the next time somebody looks. */
export const isStale = (s: WorkoutSession, now: number): boolean =>
  now - (s.lastTickAt ?? s.startedAt ?? now) > WORKOUT_AUTO_CLOSE_MS;

// ---------------------------------------------------------------------------
// The record of a finished workout. The phone's log is its first place;
// a signed-in client's records are also sent to the server from there.

export type RecordState =
  /** Every unit ticked. */
  | "done"
  /** Some units ticked. */
  | "part"
  /** Skipped by the client: an optional one, or one that hurt. */
  | "skipped"
  /** Nothing ticked. */
  | "none"
  /** Skipped by Alişan. */
  | "off";

export interface RecordedExercise {
  key: string;
  name: string;
  /** Units done and asked (sets, or sides of sets for a timed "each side"). */
  done: number;
  asked: number;
  state: RecordState;
}

export interface WorkoutLogEntry {
  /** Made on the phone, so sending it twice changes nothing. Null for a record from before the deck. */
  id: string | null;
  /** 1-based day number in the program. */
  dayNumber: number;
  dayTitle: string;
  /** Null for a record from before the deck. */
  startedAt: number | null;
  finishedAt: number;
  /** Null when the old list kept no time (a day with one exercise). */
  seconds: number | null;
  /** Exercises fully ticked / that counted (required ones, and optional ones the client did). */
  done: number;
  total: number;
  /** The names of the required exercises left unticked, in order. */
  leftOut: string[];
  /** Every exercise of the day, or null for a record from before the deck. */
  exercises: RecordedExercise[] | null;
}

/** The record of a finished (or auto-closed) workout; null when nothing was ticked. */
export function finishEntry(
  s: WorkoutSession,
  asks: readonly RecordAsk[],
  { id, dayNumber, dayTitle }: { id: string; dayNumber: number; dayTitle: string },
  finishedAt: number,
): WorkoutLogEntry | null {
  if (!hasTicks(s)) return null;
  const exercises = asks.map((ask, i): RecordedExercise => {
    const done = Math.min(s.ticks[i] ?? 0, ask.units);
    const state: RecordState = ask.off
      ? "off"
      : done >= ask.units
        ? "done"
        : done > 0
          ? "part"
          : s.skipped[i]
            ? "skipped"
            : "none";
    return { key: ask.key, name: ask.name, done, asked: ask.units, state };
  });
  const counted = asks
    .map((_, i) => i)
    .filter((i) => (isRequired(asks, i) && !s.skipped[i]) || (!asks[i].off && s.ticks[i] > 0));
  return {
    id,
    dayNumber,
    dayTitle,
    startedAt: s.startedAt ?? finishedAt,
    finishedAt,
    seconds: workoutSeconds(s, finishedAt),
    done: counted.filter((i) => isComplete(s, asks, i)).length,
    total: counted.length,
    leftOut: notTicked(s, asks).map((i) => asks[i].name),
    exercises,
  };
}

export const WORKOUT_LOG_MAX = 60;

/** The log with `entry` added, newest first by finishedAt, at most WORKOUT_LOG_MAX entries. */
export function addLogEntry(log: readonly WorkoutLogEntry[], entry: WorkoutLogEntry): WorkoutLogEntry[] {
  return [entry, ...log.filter((e) => entry.id === null || e.id !== entry.id)]
    .sort((a, b) => b.finishedAt - a.finishedAt)
    .slice(0, WORKOUT_LOG_MAX);
}

/** The phone's log and the server's records as one, newest first; the phone knows more about its own. */
export function mergeLogs(phone: readonly WorkoutLogEntry[], server: readonly WorkoutLogEntry[]): WorkoutLogEntry[] {
  const ids = new Set(phone.map((e) => e.id));
  return [...phone, ...server.filter((e) => !ids.has(e.id))].sort((a, b) => b.finishedAt - a.finishedAt).slice(0, WORKOUT_LOG_MAX);
}

const isInt = (v: unknown, min = 0): v is number => typeof v === "number" && Number.isInteger(v) && v >= min;
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((n) => typeof n === "string");
const RECORD_STATES: ReadonlySet<string> = new Set<RecordState>(["done", "part", "skipped", "none", "off"]);

/** The exercises of a stored record; null when they are missing or broken. */
export function asExercises(v: unknown): RecordedExercise[] | null {
  if (!Array.isArray(v)) return null;
  const out: RecordedExercise[] = [];
  for (const row of v) {
    if (!row || typeof row !== "object") return null;
    const { key, name, done, asked, state } = row as Record<string, unknown>;
    if (typeof key !== "string" || typeof name !== "string" || !isInt(done) || !isInt(asked, 1)) return null;
    if (typeof state !== "string" || !RECORD_STATES.has(state)) return null;
    out.push({ key, name, done, asked, state: state as RecordState });
  }
  return out;
}

/** One stored entry, of this version or of the old list (minutes only, no exercises); null when broken. */
export function parseLogEntry(v: unknown): WorkoutLogEntry | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (!isInt(o.dayNumber, 1) || typeof o.dayTitle !== "string" || !isTime(o.finishedAt)) return null;
  if (!isInt(o.done) || !isInt(o.total) || o.done > o.total || !isStrings(o.leftOut)) return null;
  const base = {
    dayNumber: o.dayNumber,
    dayTitle: o.dayTitle,
    finishedAt: o.finishedAt,
    done: o.done,
    total: o.total,
    leftOut: [...o.leftOut],
  };
  if ("minutes" in o) {
    if (!(o.minutes === null || isInt(o.minutes))) return null;
    return { ...base, id: null, startedAt: null, seconds: o.minutes === null ? null : o.minutes * 60, exercises: null };
  }
  if (!(o.id === null || (typeof o.id === "string" && o.id)) || !(o.startedAt === null || isTime(o.startedAt))) return null;
  if (!(o.seconds === null || isInt(o.seconds))) return null;
  const exercises = asExercises(o.exercises);
  if (o.exercises !== null && !exercises) return null;
  return { ...base, id: o.id as string | null, startedAt: o.startedAt as number | null, seconds: o.seconds as number | null, exercises };
}

export function serializeLog(log: readonly WorkoutLogEntry[]): string {
  return JSON.stringify(log);
}

/** The stored log, also the old list's; broken data gives [], broken entries are dropped. Never throws. */
export function parseLog(raw: string | null | undefined): WorkoutLogEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(parseLogEntry)
      .filter((e): e is WorkoutLogEntry => e !== null)
      .slice(0, WORKOUT_LOG_MAX);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Storage formats (localStorage, only through components/workout/workout-storage)

export const WORKOUT_STORAGE_VERSION = 3;
/** Round 1's overlay sessions: ignored and removed. */
export const LEGACY_WORKOUT_PREFIX = "twa-workout:v1:";

/** twa-workout:v3:<scope>:<dayNumber> (scope = program id, or a hash of the link token). */
export function workoutStorageKey(scope: string, dayNumber: number, version = WORKOUT_STORAGE_VERSION): string {
  return `twa-workout:v${version}:${scope}:${dayNumber}`;
}

/** The staff preview's own place on their device: never the client's workout, also on a shared one. */
export const previewScope = (programId: string): string => `preview-${programId}`;

/** twa-workout-log:v1:<scope>: the program's finished workouts, newest first (old and new entries). */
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

/** The day's exercise names in order, as Alişan wrote them (never ids: they change on every Save). */
export function dayFingerprint(names: readonly string[]): string {
  return `${names.length}-${fnv1a(JSON.stringify(names))}`;
}

/** The day a running workout belongs to, as it was when it was last saved. */
export interface TrainedDay {
  title: string;
  asks: readonly RecordAsk[];
  /** When the server read the program this day comes from: a page from before Alişan's last save knows less. */
  asOf?: number;
}

export function serializeSession(s: WorkoutSession, fingerprint: string, day?: TrainedDay): string {
  const kept = day && {
    title: day.title,
    asks: day.asks.map(({ key, name, units, timedSides, optional, off }) => ({ key, name, units, timedSides, optional, off })),
    ...(day.asOf !== undefined && { asOf: day.asOf }),
  };
  return JSON.stringify({ v: WORKOUT_STORAGE_VERSION, fp: fingerprint, ...s, ...(kept && { day: kept }) });
}

/** The day kept with a stored workout and its fingerprint; null for one of the old list, or a broken one. */
export function parseTrainedDay(raw: string): (TrainedDay & { fingerprint: string }) | null {
  const o = storedObject(raw);
  const day = o?.day as { title?: unknown; asks?: unknown; asOf?: unknown } | undefined;
  if (typeof o?.fp !== "string" || !day || typeof day !== "object" || typeof day.title !== "string" || !Array.isArray(day.asks)) return null;
  const asks: RecordAsk[] = [];
  for (const row of day.asks as unknown[]) {
    const { key, name, units, timedSides, optional, off } = (row ?? {}) as Record<string, unknown>;
    if (typeof key !== "string" || typeof name !== "string" || !isInt(units, 1)) return null;
    const sides: Partial<RecordAsk> = timedSides === 1 || timedSides === 2 ? { timedSides } : {};
    asks.push({ key, name, units, ...sides, optional: optional === true, off: off === true });
  }
  return { title: day.title, asks, fingerprint: o.fp, ...(isTime(day.asOf) && { asOf: day.asOf }) };
}

function storedObject(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const isInts = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every((t) => isInt(t));
const isBools = (v: unknown, n: number): v is boolean[] =>
  Array.isArray(v) && v.length === n && v.every((b) => typeof b === "boolean");

/**
 * A stored session, or null when it can't be used: unparsable, another
 * version, another day (fingerprint), a broken shape, or finished. Ticks are
 * counted as today's units (Alişan may have lowered the sets); a timer on an
 * exercise that is no longer timed is dropped. The list's running workout
 * (v2) is read too, so nobody loses one on the day the deck arrives. Age is
 * the caller's business (isStale). Never throws.
 */
export function parseStoredSession(
  raw: string | null | undefined,
  fingerprint: string,
  asks: readonly (Counted & Partial<Pick<ExerciseAsk, "kind" | "highSec">>)[],
): WorkoutSession | null {
  const o = storedObject(raw);
  const n = asks.length;
  if (!o || o.fp !== fingerprint || n === 0 || o.finishedAt !== null) return null;
  if (!isInts(o.ticks, n)) return null;
  const before = parseTrainedDay(raw!)?.asks;
  const ticks = o.ticks.map((t, i) => ticksAs(t, before?.[i] ?? asks[i], asks[i]));

  if (o.v === 2) {
    if (!isTime(o.startedAt) || !isTime(o.lastTickAt) || !isBools(o.hidden, n)) return null;
    const open = isInt(o.open) && o.open < n ? o.open : null;
    const first = ticks.findIndex((t, i) => t < asks[i].units);
    return {
      id: null,
      startedAt: o.startedAt,
      baseMs: 0,
      since: o.startedAt,
      lastTickAt: Math.max(o.startedAt, o.lastTickAt),
      changedAt: Math.max(o.startedAt, o.lastTickAt),
      ticks,
      skipped: [...o.hidden],
      at: open ?? Math.max(0, first),
      timer: null,
      asked: false,
      finishedAt: null,
    };
  }

  if (o.v !== WORKOUT_STORAGE_VERSION || !isBools(o.skipped, n) || !isInt(o.at) || !isTime(o.baseMs)) return null;
  if (![o.startedAt, o.since, o.lastTickAt].every((t) => t === null || isTime(t))) return null;
  let timer: WorkoutTimer | null = null;
  if (o.timer !== null && o.timer !== undefined) {
    const t = o.timer as Record<string, unknown>;
    if (typeof t !== "object" || !isInt(t.position) || t.position >= n || !isTime(t.baseMs)) return null;
    if (!(t.since === null || isTime(t.since)) || (t.phase !== "prep" && t.phase !== "run")) return null;
    const { kind = "free", highSec = 0 } = asks[t.position];
    if (isTimed({ kind, highSec })) {
      timer = { position: t.position, phase: t.phase, baseMs: t.baseMs, since: t.since as number | null };
    }
  }
  return {
    id: typeof o.id === "string" && o.id ? o.id : null,
    startedAt: o.startedAt as number | null,
    baseMs: o.baseMs,
    since: o.since as number | null,
    lastTickAt: o.lastTickAt as number | null,
    // One from before it was kept: its last tick was its last change.
    changedAt: isTime(o.changedAt) ? o.changedAt : ((o.lastTickAt ?? o.startedAt) as number | null),
    ticks,
    skipped: [...o.skipped],
    at: Math.min(o.at, n - 1),
    timer,
    asked: o.asked === true,
    finishedAt: null,
  };
}
