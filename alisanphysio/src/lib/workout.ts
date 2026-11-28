/**
 * Workout mode: the pure logic behind the one-exercise-per-screen overlay
 * (components/workout). What one exercise asks for, the session reducer, the
 * ring timer phases, progress, the finish stats and the localStorage format.
 * No React, no DOM, no clock: every action carries its own `now`, so the Node
 * tests drive it with fixed timestamps.
 *
 * Positions, never ids: an exercise is its 0-based position in the day (the
 * database ids change on every Save), and a stored session is only reused for
 * the same exercise names in the same order (dayFingerprint).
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
  /** Sets to do; null, 0 or less counts as one. */
  sets: number;
  kind: DoseKind;
  dose: ParsedDose;
  /** "each side" in the text. */
  side: boolean;
  /** Timer rounds inside one set: 2 for a timed "each side", else 1. */
  timedSides: 1 | 2;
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
  return {
    sets,
    kind: dose.kind,
    dose,
    side: dose.side,
    timedSides: timed && dose.side ? 2 : 1,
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

// ---------------------------------------------------------------------------
// The coaching text on the exercise screen

export interface WorkoutCoaching {
  /** The Goal, shown plain and muted under the dose (empty when there is none). */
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

export type ItemStatus = "done" | "skipped" | "later";

/** A timestamp timer: running while `since` is set; elapsed = baseMs + (now - since). */
export interface WorkoutTimer {
  baseMs: number;
  since: number | null;
}

export interface WorkoutSession {
  /** Exercise positions in the order they come up (Later moves one to the end). */
  queue: number[];
  /** Index into `queue` of the exercise on screen. */
  pos: number;
  /** Per exercise position. */
  status: (ItemStatus | null)[];
  /** Sets done, per exercise position. */
  sets: number[];
  /** The side of a timed "each side" exercise on screen. */
  side: 1 | 2;
  /** Optional exercises the client said "Do it" to, per position. */
  accepted: boolean[];
  timer: WorkoutTimer;
  startedAt: number;
  updatedAt: number;
  /** Set when the finish screen is reached. */
  finishedAt: number | null;
}

export type WorkoutAction =
  | { type: "primary"; now: number }
  | { type: "later"; now: number }
  | { type: "skip"; now: number }
  | { type: "back"; now: number }
  | { type: "jump"; pos: number; now: number }
  | { type: "acceptOptional"; now: number }
  | { type: "pause"; now: number }
  | { type: "finish"; now: number };

const IDLE: WorkoutTimer = { baseMs: 0, since: null };

export function newSession(total: number, now: number): WorkoutSession {
  return {
    queue: Array.from({ length: total }, (_, i) => i),
    pos: 0,
    status: Array.from({ length: total }, () => null),
    sets: Array.from({ length: total }, () => 0),
    side: 1,
    accepted: Array.from({ length: total }, () => false),
    timer: { ...IDLE },
    startedAt: now,
    updatedAt: now,
    finishedAt: null,
  };
}

/** The exercise position on screen. */
export const currentIndex = (s: WorkoutSession): number => s.queue[s.pos];

const finished = (status: ItemStatus | null) => status === "done" || status === "skipped";

/** The queue position the workout moves on to from `s.pos`: the next unfinished one, wrapping to the start; null = finish. */
function nextPos(s: WorkoutSession): number | null {
  for (let p = s.pos + 1; p < s.queue.length; p++) if (!finished(s.status[s.queue[p]])) return p;
  for (let p = 0; p < s.pos; p++) if (!finished(s.status[s.queue[p]])) return p;
  return null;
}

/** The exercise that comes after this one ("Next <name>"), or null ("Last one."). */
export function upNext(s: WorkoutSession): number | null {
  const p = nextPos(s);
  return p === null ? null : s.queue[p];
}

/** Later: not on the last queue item, not on a done one, and something else is still to do. */
export const canLater = (s: WorkoutSession): boolean =>
  s.finishedAt === null &&
  s.pos < s.queue.length - 1 &&
  s.status[currentIndex(s)] !== "done" &&
  s.queue.some((index, p) => p !== s.pos && !finished(s.status[index]));

export const canBack = (s: WorkoutSession): boolean => s.finishedAt === null && s.pos > 0;

/** Skip: not on a done exercise (its primary is already "Next"). */
export const canSkip = (s: WorkoutSession): boolean => s.finishedAt === null && s.status[currentIndex(s)] !== "done";

/** The optional question is showing: an optional exercise not yet accepted and not done. */
export function optionalPending(s: WorkoutSession, asks: readonly ExerciseAsk[]): boolean {
  const i = currentIndex(s);
  return Boolean(asks[i]?.optional) && !s.accepted[i] && s.status[i] !== "done";
}

/** The timer's elapsed time, unclamped (never negative). */
export function timerElapsed(timer: WorkoutTimer, now: number): number {
  return Math.max(0, timer.baseMs + (timer.since === null ? 0 : Math.max(0, now - timer.since)));
}

const highMsOf = (ask: ExerciseAsk) => Math.max(ask.lowSec, ask.highSec) * 1000;

/** Move to another queue item: first side, timer reset. */
const moveTo = (s: WorkoutSession, pos: number, now: number, patch: Partial<WorkoutSession> = {}): WorkoutSession => ({
  ...s,
  ...patch,
  pos,
  side: 1,
  timer: { ...IDLE },
  updatedAt: now,
});

/** Move on after the current item got finished (done / skipped) in `next`. */
function advance(next: WorkoutSession, now: number): WorkoutSession {
  const p = nextPos(next);
  if (p === null) return { ...next, side: 1, timer: { ...IDLE }, updatedAt: now, finishedAt: now };
  return moveTo(next, p, now);
}

const withAt = <T>(list: readonly T[], index: number, value: T): T[] => list.map((v, i) => (i === index ? value : v));

/** One set (all its sides) of the current exercise is done. */
function completeSet(s: WorkoutSession, ask: ExerciseAsk, now: number): WorkoutSession {
  const i = currentIndex(s);
  const done = s.sets[i] + 1;
  const sets = withAt(s.sets, i, done);
  if (done >= ask.sets) return advance({ ...s, sets, status: withAt(s.status, i, "done") }, now);
  return { ...s, sets, side: 1, timer: { ...IDLE }, updatedAt: now };
}

/**
 * The reducer. Unknown or not-allowed actions return the SAME object (no
 * re-render, nothing to save). A finished session takes no more actions.
 */
export function workoutStep(s: WorkoutSession, action: WorkoutAction, asks: readonly ExerciseAsk[]): WorkoutSession {
  if (s.finishedAt !== null || s.queue.length === 0) return s;
  const now = action.now;
  const i = currentIndex(s);
  const ask = asks[i];
  if (!ask) return s;

  switch (action.type) {
    case "primary": {
      if (s.status[i] === "done") return advance(s, now);
      if (optionalPending(s, asks)) return s;
      if (ask.kind !== "time") return completeSet(s, ask, now);
      const highMs = highMsOf(ask);
      const elapsed = Math.min(highMs, timerElapsed(s.timer, now));
      if (elapsed < ask.lowSec * 1000) {
        const timer = s.timer.since === null ? { baseMs: elapsed, since: now } : { baseMs: elapsed, since: null };
        return { ...s, timer, updatedAt: now };
      }
      if (ask.timedSides === 2 && s.side === 1) return { ...s, side: 2, timer: { ...IDLE }, updatedAt: now };
      return completeSet(s, ask, now);
    }
    case "later": {
      if (!canLater(s)) return s;
      const queue = s.queue.filter((_, p) => p !== s.pos).concat(i);
      const status = withAt(s.status, i, "later");
      // Up next is the first unfinished exercise from here (wrapping), never a
      // done one that happens to follow after a jump; the one moved comes last.
      const open = (p: number) => !finished(status[queue[p]]);
      let pos = queue.length - 1;
      for (let p = s.pos; p < queue.length - 1; p++) if (open(p)) { pos = p; break; }
      if (pos === queue.length - 1) for (let p = 0; p < s.pos; p++) if (open(p)) { pos = p; break; }
      return moveTo(s, pos, now, { queue, status });
    }
    case "skip":
      // A done exercise (after Back or a jump) stays done: Skip only moves on.
      if (s.status[i] === "done") return advance(s, now);
      return advance({ ...s, status: withAt(s.status, i, "skipped") }, now);
    case "back":
      return canBack(s) ? moveTo(s, s.pos - 1, now) : s;
    case "jump": {
      const pos = Math.min(s.queue.length - 1, Math.max(0, Math.floor(action.pos)));
      return moveTo(s, pos, now);
    }
    case "acceptOptional":
      return s.accepted[i] ? s : { ...s, accepted: withAt(s.accepted, i, true), updatedAt: now };
    case "pause": {
      if (s.timer.since === null) return s;
      const baseMs = ask.kind === "time" ? Math.min(highMsOf(ask), timerElapsed(s.timer, now)) : timerElapsed(s.timer, now);
      return { ...s, timer: { baseMs, since: null }, updatedAt: now };
    }
    case "finish":
      // Ending early: whatever is not done counts as skipped.
      return {
        ...s,
        status: s.status.map((st) => (st === "done" ? st : "skipped")),
        side: 1,
        timer: { ...IDLE },
        updatedAt: now,
        finishedAt: now,
      };
    default:
      return s;
  }
}

// ---------------------------------------------------------------------------
// What the screen shows

export type PrimaryKind =
  /** The optional question is open: Skip it / Do it instead of a primary. */
  | { kind: "optional" }
  /** A done exercise (after Back or a jump). */
  | { kind: "next" }
  /** "Set N done" (sets > 1). */
  | { kind: "set_done"; set: number }
  /** "Done" (one set). */
  | { kind: "done" }
  | { kind: "start" }
  | { kind: "pause" }
  | { kind: "resume" }
  /** A timed "each side" reached its lower bound on the first side. */
  | { kind: "other_side" };

export function primaryFor(s: WorkoutSession, asks: readonly ExerciseAsk[], now: number): PrimaryKind {
  const i = currentIndex(s);
  const ask = asks[i];
  if (s.status[i] === "done") return { kind: "next" };
  if (optionalPending(s, asks)) return { kind: "optional" };
  if (!ask) return { kind: "done" };
  if (ask.kind === "time") {
    const phase = timerPhase(ask.lowSec, ask.highSec, timerElapsed(s.timer, now), s.timer.since !== null).phase;
    if (phase === "idle") return { kind: "start" };
    if (phase === "running") return { kind: "pause" };
    if (phase === "paused") return { kind: "resume" };
    if (ask.timedSides === 2 && s.side === 1) return { kind: "other_side" };
  }
  return ask.sets > 1 ? { kind: "set_done", set: Math.min(ask.sets, s.sets[i] + 1) } : { kind: "done" };
}

export type TimerPhaseName = "idle" | "running" | "paused" | "target" | "max";

export interface TimerPhase {
  phase: TimerPhaseName;
  /** Left until the lower bound (0 once reached). */
  remainingMs: number;
  /** Clamped to the upper bound: the timer stops there by itself. */
  elapsedMs: number;
  /** The ring: 0 to 1 while counting down to the lower bound, then full. */
  fraction: number;
}

/**
 * The ring timer: it counts DOWN to the lower bound ("30-45 sec": 30), then
 * counts UP to the upper bound and stops there (45). A reversed range reads as
 * its lower bound only.
 */
export function timerPhase(lowSec: number, highSec: number, elapsedMs: number, running: boolean): TimerPhase {
  const lowMs = Math.max(0, lowSec) * 1000;
  const highMs = Math.max(lowMs, highSec * 1000);
  const elapsed = Math.min(highMs, Math.max(0, elapsedMs));
  if (elapsed >= highMs) return { phase: "max", remainingMs: 0, elapsedMs: elapsed, fraction: 1 };
  if (elapsed >= lowMs) return { phase: "target", remainingMs: 0, elapsedMs: elapsed, fraction: 1 };
  return {
    phase: running ? "running" : elapsed > 0 ? "paused" : "idle",
    remainingMs: lowMs - elapsed,
    elapsedMs: elapsed,
    fraction: lowMs > 0 ? elapsed / lowMs : 1,
  };
}

/** The progress bar: (done + skipped) / total. */
export function progressFraction(s: WorkoutSession): number {
  const total = s.status.length;
  return total ? s.status.filter(finished).length / total : 0;
}

export interface FinishStats {
  /** Whole minutes from Start to the finish (at least one). */
  minutes: number;
  /** Skipped exercises that were not optional. */
  missed: number;
  optionalSkipped: number;
}

export function finishStats(s: WorkoutSession, asks: readonly ExerciseAsk[], now: number): FinishStats {
  const end = s.finishedAt ?? now;
  let missed = 0;
  let optionalSkipped = 0;
  s.status.forEach((st, i) => {
    if (st !== "skipped") return;
    if (asks[i]?.optional) optionalSkipped++;
    else missed++;
  });
  return { minutes: Math.max(1, Math.round((end - s.startedAt) / 60_000)), missed, optionalSkipped };
}

/** Anything happened since Start (a set, a status, a move, a timer). */
export function hasProgress(s: WorkoutSession): boolean {
  return (
    s.pos > 0 ||
    s.status.some((st) => st !== null) ||
    s.sets.some((n) => n > 0) ||
    s.side !== 1 ||
    s.timer.baseMs > 0 ||
    s.timer.since !== null
  );
}

/** The resume card shows: not finished and something was done. */
export const canResume = (s: WorkoutSession): boolean => s.finishedAt === null && hasProgress(s);

export interface ResumeInfo {
  /** The exercise position on screen. */
  index: number;
  /** " · set N": the next set when at least one is done, else null. */
  set: number | null;
  fraction: number;
}

export function resumeInfo(s: WorkoutSession): ResumeInfo {
  const index = currentIndex(s);
  const done = s.sets[index] ?? 0;
  return { index, set: done > 0 && s.status[index] !== "done" ? done + 1 : null, fraction: progressFraction(s) };
}

// ---------------------------------------------------------------------------
// Storage (localStorage on the client's own phone; nothing goes to the server)

export const WORKOUT_STORAGE_VERSION = 1;
export const WORKOUT_MAX_AGE_MS = 48 * 60 * 60 * 1000;

/** twa-workout:v1:<scope>:<dayNumber> (scope = program id, or a hash of the link token). */
export function workoutStorageKey(scope: string, dayNumber: number): string {
  return `twa-workout:v${WORKOUT_STORAGE_VERSION}:${scope}:${dayNumber}`;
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
    queue: s.queue,
    pos: s.pos,
    status: s.status,
    sets: s.sets,
    side: s.side,
    accepted: s.accepted,
    timer: s.timer,
    startedAt: s.startedAt,
    updatedAt: s.updatedAt,
    finishedAt: s.finishedAt,
  });
}

const isInt = (v: unknown, min = 0): v is number => typeof v === "number" && Number.isInteger(v) && v >= min;
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const STATUSES = new Set<unknown>([null, "done", "skipped", "later"]);

/**
 * A stored session, or null when it can't be used: unparsable, another
 * version, another day (fingerprint), older than 48 hours, a broken shape, or
 * already finished. Never throws.
 */
export function parseStoredSession(
  raw: string | null | undefined,
  { fingerprint, total, now }: { fingerprint: string; total: number; now: number },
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
  if (o.v !== WORKOUT_STORAGE_VERSION || o.fp !== fingerprint) return null;
  if (!isTime(o.startedAt) || !isTime(o.updatedAt) || now - o.updatedAt > WORKOUT_MAX_AGE_MS) return null;
  if (o.finishedAt !== null) return null;

  const { queue, status, sets, accepted, timer } = o;
  if (!Array.isArray(queue) || queue.length !== total || total === 0) return null;
  const seen = new Set<number>();
  for (const q of queue) {
    if (!isInt(q) || q >= total || seen.has(q)) return null;
    seen.add(q);
  }
  if (!isInt(o.pos) || o.pos >= total) return null;
  if (!Array.isArray(status) || status.length !== total || !status.every((st) => STATUSES.has(st))) return null;
  if (!Array.isArray(sets) || sets.length !== total || !sets.every((n) => isInt(n))) return null;
  if (!Array.isArray(accepted) || accepted.length !== total || !accepted.every((b) => typeof b === "boolean")) return null;
  if (o.side !== 1 && o.side !== 2) return null;
  if (!timer || typeof timer !== "object") return null;
  const { baseMs, since } = timer as Record<string, unknown>;
  if (!isTime(baseMs) || !(since === null || isTime(since))) return null;

  return {
    queue: queue as number[],
    pos: o.pos,
    status: status as (ItemStatus | null)[],
    sets: sets as number[],
    side: o.side,
    accepted: accepted as boolean[],
    timer: { baseMs, since: since as number | null },
    startedAt: o.startedAt,
    updatedAt: o.updatedAt,
    finishedAt: null,
  };
}
