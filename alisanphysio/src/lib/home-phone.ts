/**
 * The phone in the home page's hero: four exercises, three sets each, one
 * button. A demo that lives in the page only; it never touches the app's own
 * workout (lib/workout.ts) or its storage.
 */
import type { Move } from "@/lib/figure";

export const PHONE_MOVES = ["squat", "hinge", "lunge", "press"] as const satisfies readonly Move[];
export type PhoneMove = (typeof PHONE_MOVES)[number];
export const PHONE_SETS = 3;

export interface PhoneState {
  open: PhoneMove;
  sets: Readonly<Record<PhoneMove, number>>;
  /** When the first set was done, and the last one; null: not yet. */
  startedAt: number | null;
  endedAt: number | null;
  /** One exercise was finished: from then on the line speaks about the visitor's own program. */
  finishedOne: boolean;
}

const NO_SETS: PhoneState["sets"] = { squat: 0, hinge: 0, lunge: 0, press: 0 };

export const PHONE_START: PhoneState = { open: "squat", sets: NO_SETS, startedAt: null, endedAt: null, finishedOne: false };

export const isFinished = (state: PhoneState, move: PhoneMove) => state.sets[move] >= PHONE_SETS;
const allFinished = (state: PhoneState) => PHONE_MOVES.every((move) => isFinished(state, move));

/** What the button says: the set it does, the next exercise, or the start over. */
export function phoneButton(state: PhoneState): { does: "set"; set: number } | { does: "next" | "again" } {
  if (!isFinished(state, state.open)) return { does: "set", set: state.sets[state.open] + 1 };
  return { does: allFinished(state) ? "again" : "next" };
}

export function tapPhone(state: PhoneState, now: number): PhoneState {
  const button = phoneButton(state);
  if (button.does === "set") {
    const next: PhoneState = {
      ...state,
      sets: { ...state.sets, [state.open]: button.set },
      startedAt: state.startedAt ?? now,
      finishedOne: state.finishedOne || button.set === PHONE_SETS,
    };
    return allFinished(next) ? { ...next, endedAt: now } : next;
  }
  if (button.does === "again") return { ...PHONE_START, finishedOne: true };
  return { ...state, open: PHONE_MOVES.find((move) => !isFinished(state, move)) ?? state.open };
}

export const openOnPhone = (state: PhoneState, move: PhoneMove): PhoneState => ({ ...state, open: move });

/** "0:00", "1:05": the time since the first set; it stops with the last one. */
export function phoneClock(state: PhoneState, now: number): string {
  const seconds = state.startedAt === null ? 0 : Math.max(0, Math.floor(((state.endedAt ?? now) - state.startedAt) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
