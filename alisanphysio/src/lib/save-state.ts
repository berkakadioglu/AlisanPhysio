/**
 * The small line under the day's name in a workout: where the last thing that
 * was done is kept right now. It says "Saved" only for a change the account
 * confirmed. Pure; components/workout/save-line draws it.
 */

/** A change without an answer for this long is said to be on this phone, which it is. */
export const ANSWER_MS = 4000;
/** "Welcome back" stands this long. */
export const WELCOME_MS = 4000;

export type SaveState =
  /** The staff preview. */
  | "preview"
  /** The page was loaded and picked up a workout with ticks. */
  | "back"
  /** On its way to the account. */
  | "saving"
  /** The account has the last change. */
  | "saved"
  /** Only the phone has it. */
  | "phone"
  /** Nobody has it: it is lost when the page goes. */
  | "none";

export interface Saving {
  preview: boolean;
  /** The workout has a tick. */
  ticked: boolean;
  /** The last change (WorkoutSession.changedAt). */
  changedAt: number | null;
  /** The phone's storage took it. */
  onPhone: boolean;
  /** Changes of this workout go to the account: a client's own page, and the database has a place for them. */
  toAccount: boolean;
  /** The last change the account confirmed. */
  savedAt: number | null;
  /** The last change was made less than ANSWER_MS ago, and no try has failed. */
  waiting: boolean;
  /** Picked up a moment ago. */
  welcome: boolean;
}

/** Null before the first tick. */
export function saveState({ preview, ticked, changedAt, onPhone, toAccount, savedAt, waiting, welcome }: Saving): SaveState | null {
  if (preview) return "preview";
  if (!ticked || changedAt === null) return null;
  if (welcome) return "back";
  if (toAccount && savedAt !== null && savedAt >= changedAt) return "saved";
  if (toAccount && waiting) return "saving";
  return onPhone ? "phone" : "none";
}

/** The two a screen reader says by itself: not every set that was saved. */
export const isWorrying = (state: SaveState | null): boolean => state === "phone" || state === "none";
