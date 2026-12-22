/**
 * A running workout meets its program again: after a reload, in another tab,
 * the next day, or after Alişan saved the day meanwhile. What was ticked is
 * never thrown away. It goes on where it was, moves to where its day is now,
 * or is written down as of its last tick. Pure.
 */
import { normalizedExerciseName } from "@/lib/exercise-key";
import {
  finishEntry,
  hasTicks,
  isSettled,
  isStale,
  parseStoredSession,
  parseTrainedDay,
  type ExerciseAsk,
  type RecordAsk,
  type TrainedDay,
  type WorkoutLogEntry,
  type WorkoutSession,
} from "@/lib/workout";

/** One stored workout: the number its day had, and the text the phone kept. */
export interface StoredWorkout {
  dayNumber: number;
  raw: string;
}

/** A day of the program as it is now. */
export interface DayNow {
  title: string;
  print: string;
  asks: readonly ExerciseAsk[];
}

const same = (a: string, b: string): boolean => normalizedExerciseName(a) === normalizedExerciseName(b);

const writeDown = (session: WorkoutSession, day: TrainedDay, dayNumber: number, now: number, newId: () => string): WorkoutLogEntry | null =>
  finishEntry(session, day.asks, { id: session.id ?? newId(), dayNumber, dayTitle: day.title }, session.lastTickAt ?? now);

/** The workout with the day it was trained on; null for one that can't be read (the old list kept no day). */
function readKept(raw: string): { session: WorkoutSession; day: TrainedDay } | null {
  const day = parseTrainedDay(raw);
  const session = day && parseStoredSession(raw, day.fingerprint, day.asks);
  return session && { session, day };
}

/** The ticks on the exercises that are still there; null when none of the work is. */
function carryOver({ session, day }: { session: WorkoutSession; day: TrainedDay }, asks: readonly ExerciseAsk[]): WorkoutSession | null {
  const used = new Set<number>();
  const from = asks.map((ask) => {
    const free = (matches: (a: RecordAsk) => boolean) => day.asks.findIndex((a, i) => !used.has(i) && matches(a));
    const byKey = free((a) => a.key === ask.key);
    const at = byKey >= 0 ? byKey : free((a) => same(a.name, ask.name));
    if (at >= 0) used.add(at);
    return at;
  });
  const next: WorkoutSession = {
    ...session,
    ticks: from.map((at, i) => (at < 0 ? 0 : Math.min(session.ticks[at], asks[i].units))),
    skipped: from.map((at) => at >= 0 && session.skipped[at]),
    timer: null,
  };
  if (hasTicks(session) ? !hasTicks(next) : used.size === 0) return null;
  const at = from.indexOf(session.at);
  const open = asks.findIndex((_, i) => !isSettled(next, asks, i));
  return { ...next, at: at >= 0 ? at : Math.max(0, open) };
}

export interface TakenUp {
  /** By day index. */
  sessions: Record<number, WorkoutSession>;
  /** Written down now: forgotten for 12 hours, or their day is gone. */
  closed: WorkoutLogEntry[];
  /** The stored day numbers that are right as they are; every other one is stored anew or removed. */
  stay: Set<number>;
}

export function takeUp(stored: readonly StoredWorkout[], days: readonly DayNow[], now: number, newId: () => string): TakenUp {
  const out: TakenUp = { sessions: {}, closed: [], stay: new Set() };
  const free = (i: number) => days[i] !== undefined && out.sessions[i] === undefined;
  const close = (session: WorkoutSession, day: TrainedDay, dayNumber: number) => {
    const entry = writeDown(session, day, dayNumber, now, newId);
    if (entry) out.closed.push(entry);
  };

  // First those whose day is as it was, so that no other one takes their place.
  const moved: StoredWorkout[] = [];
  for (const one of stored) {
    const i = one.dayNumber - 1;
    const session = free(i) ? parseStoredSession(one.raw, days[i].print, days[i].asks) : null;
    if (!session) moved.push(one);
    else if (isStale(session, now)) {
      const kept = readKept(one.raw);
      close(kept?.session ?? session, kept?.day ?? days[i], one.dayNumber);
    } else {
      out.sessions[i] = session;
      out.stay.add(one.dayNumber);
    }
  }

  for (const { dayNumber, raw } of moved) {
    const kept = readKept(raw);
    if (!kept) continue;
    // The same exercises further down or up, the same title, or the same place.
    const order = days
      .map((day, i) => ({ i, rank: Number(day.print === parseTrainedDay(raw)?.fingerprint) * 4 + Number(same(day.title, kept.day.title)) * 2 + Number(i === dayNumber - 1) }))
      .filter(({ i, rank }) => rank > 0 && free(i))
      .sort((a, b) => b.rank - a.rank);
    const place = order.map(({ i }) => ({ i, session: carryOver(kept, days[i].asks) })).find(({ session }) => session !== null);
    if (!place?.session || isStale(kept.session, now)) close(kept.session, kept.day, place ? place.i + 1 : dayNumber);
    else out.sessions[place.i] = place.session;
  }
  return out;
}

/**
 * The workouts of a program that is not open: the forgotten ones are written
 * down (`all`: every one, because the phone lets go of them). `gone` are the
 * stored day numbers to remove.
 */
export function closeForgotten(stored: readonly StoredWorkout[], now: number, newId: () => string, all = false): { closed: WorkoutLogEntry[]; gone: number[] } {
  const closed: WorkoutLogEntry[] = [];
  const gone: number[] = [];
  for (const { dayNumber, raw } of stored) {
    const kept = readKept(raw);
    if (!kept || !(all || isStale(kept.session, now))) continue;
    const entry = writeDown(kept.session, kept.day, dayNumber, now, newId);
    if (entry) closed.push(entry);
    gone.push(dayNumber);
  }
  return { closed, gone };
}
