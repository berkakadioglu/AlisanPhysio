/**
 * What a finger, or a trackpad, on the workout's pages means: whose gesture it
 * is, how far the page follows, and where it ends. One gesture is one exercise
 * at most, and it always ends on a whole page. Pure;
 * components/deck/use-pager moves the pages.
 */

/** The finger has moved this far: now it is clear which way it goes. */
export const DECIDE_PX = 10;
/** Let go past this part of the width: the next page. */
export const PAST = 0.22;
/** A flick: at least this far, and faster than FLICK_SPEED (px per ms) at its end. */
export const FLICK_PX = 14;
export const FLICK_SPEED = 0.18;
/** "At its end": the last part of the gesture that its speed is taken from. */
export const FLICK_MS = 110;
/** Before the first and after the last page the row gives only this part of the way. */
export const EDGE = 0.25;
/** How long a page takes to its place; deck.module.css has the same time. */
export const MOVE_MS = 280;

/** Sideways is the pages', up and down is the text's; null while it is not clear yet. */
export function swipeAxis(dx: number, dy: number): "x" | "y" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE_PX) return null;
  return Math.abs(dx) > Math.abs(dy) ? "x" : "y";
}

/** How far the page goes with the finger: all of the way, a quarter of it where there is no page. */
export function followed(dx: number, width: number, { first, last }: { first: boolean; last: boolean }): number {
  const way = (dx > 0 && first) || (dx < 0 && last) ? dx * EDGE : dx;
  return Math.max(-width, Math.min(width, way));
}

/** Where the page was at a moment of the gesture. */
export type Sample = readonly [at: number, dx: number];

/** What endSpeed needs of the gesture so far, with its newest moment. */
export const sampled = (samples: readonly Sample[], next: Sample): Sample[] => [...samples.filter(([at]) => next[0] - at < FLICK_MS), next];

/** Its speed when the finger let go, in px per ms; 0 for a finger that had stopped. */
export function endSpeed(samples: readonly Sample[], dx: number, now: number): number {
  const from = samples.find(([at]) => now - at < FLICK_MS);
  return from ? (dx - from[1]) / Math.max(8, now - from[0]) : 0;
}

/** The finger let go: one page on (1), one back (-1), or stay (0). */
export function swipeStep(dx: number, width: number, speed: number): -1 | 0 | 1 {
  const side = Math.sign(dx);
  const along = speed * side;
  // Far enough, unless it was already on its way back.
  const far = Math.abs(dx) > width * PAST && along > -FLICK_SPEED;
  const flick = Math.abs(dx) > FLICK_PX && along > FLICK_SPEED;
  return width > 0 && (far || flick) ? (side < 0 ? 1 : -1) : 0;
}

/** A trackpad sends one gesture as many small steps and lets it run out for a while. */
export interface WheelState {
  /** The last step of the gesture, or null before the first one. */
  last: number | null;
  sum: number;
  /** This gesture has turned its page. */
  spent: boolean;
}

export const NO_WHEEL: WheelState = { last: null, sum: 0, spent: false };
/** This long without a step: the next one is a new gesture. */
const WHEEL_PAUSE_MS = 140;
const WHEEL_PX = 30;

/** One wheel event: `mine` is a sideways one (the page keeps it), `step` the page it turns, once per gesture. */
export function wheelStep(state: WheelState, dx: number, dy: number, now: number): { state: WheelState; mine: boolean; step: -1 | 0 | 1 } {
  if (Math.abs(dx) <= Math.abs(dy)) return { state, mine: false, step: 0 };
  const before = state.last === null || now - state.last > WHEEL_PAUSE_MS ? NO_WHEEL : state;
  const sum = before.sum + dx;
  const turns = !before.spent && Math.abs(sum) >= WHEEL_PX;
  return { state: { last: now, sum, spent: before.spent || turns }, mine: true, step: turns ? (sum > 0 ? 1 : -1) : 0 };
}

/** A sheet pulled down by its head goes past this, or with a flick (`speed` as in endSpeed). */
export const PULL_PX = 90;

export const pullCloses = (way: number, speed: number): boolean => way > PULL_PX || (way > 30 && speed > 0.5);
