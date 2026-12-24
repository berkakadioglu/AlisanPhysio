/**
 * When an exercise's video starts by itself: once its page stands still, and
 * only then. Pure; components/deck/deck keeps the state and starts it. Every
 * start is without sound (lib/youtube), so the client's music goes on.
 */

/** The page has to stand still this long: four quick swipes load one video, not four. */
export const STANDS_MS = 250;
/** Started by itself and not playing after this: the still is back, with its play button. */
export const START_LATE_MS = 3500;
/** So much of the player has to be on the screen (YouTube's rule for a start nobody tapped). */
export const VISIBLE_PART = 0.5;

export interface VideoScene {
  /** A day is open, and its last screen is not reached. */
  open: boolean;
  /** Nothing moves: no finger on the pages, none on its way. */
  still: boolean;
  /** A sheet lies over it. */
  sheet: boolean;
  /** The page is in the background. */
  hidden: boolean;
  /** The exercise has a video that can play here, and Alişan has not skipped it. */
  video: boolean;
  /** One plays, or is on its way. */
  playing: boolean;
  /** Not again until the client comes back to the exercise: they paused it, or it would not start. */
  held: boolean;
  /** "Reduce motion". */
  calm: boolean;
  /** The phone saves data. */
  saving: boolean;
  online: boolean;
}

export const startsByItself = (s: VideoScene): boolean =>
  s.open && s.still && !s.sheet && !s.hidden && s.video && !s.playing && !s.held && !s.calm && !s.saving && s.online;

interface Box {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

/** Which part of a box is on a screen of this size, 0 to 1. */
export function visiblePart(box: Box, screen: { width: number; height: number }): number {
  const area = (box.right - box.left) * (box.bottom - box.top);
  if (area <= 0) return 0;
  const wide = Math.min(box.right, screen.width) - Math.max(box.left, 0);
  const high = Math.min(box.bottom, screen.height) - Math.max(box.top, 0);
  return (Math.max(0, wide) * Math.max(0, high)) / area;
}
