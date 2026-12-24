/**
 * A running workout meets its program again: after a reload, in another tab,
 * on another phone, the next day, or after Alişan saved the day meanwhile. What
 * was ticked is never thrown away. First the phone's workouts and the copies on
 * the account become one list (`meet`), then each goes on where it was, moves
 * to where its day is now, or is written down as of its last tick (`takeUp`).
 * Pure.
 */
import { normalizedExerciseName } from "@/lib/exercise-key";
import {
  finishEntry,
  hasTicks,
  isSettled,
  isStale,
  parseStoredSession,
  parseTrainedDay,
  serializeSession,
  stopwatchMs,
  ticksAs,
  worthKeeping,
  type RecordAsk,
  type TrainedDay,
  type ExerciseAsk,
  type WorkoutLogEntry,
  type WorkoutSession,
} from "@/lib/workout";

/** One stored workout: the number its day had, and the text the phone kept. */
export interface StoredWorkout {
  dayNumber: number;
  raw: string;
}

/** A copy on the account (migration 0027), as this phone or another one last sent it. */
export interface AccountWorkout extends StoredWorkout {
  id: string;
  program: string;
  changedAt: number;
}

/** A day of the program as it is now. */
export interface DayNow {
  title: string;
  print: string;
  asks: readonly ExerciseAsk[];
  /** When the server read the program for this page. */
  asOf?: number;
}

/** A stored workout with the day it was trained on. */
export interface KeptWorkout {
  session: WorkoutSession;
  day: TrainedDay & { fingerprint: string };
}

const same = (a: string, b: string): boolean => normalizedExerciseName(a) === normalizedExerciseName(b);

const writeDown = (session: WorkoutSession, day: TrainedDay, dayNumber: number, now: number, newId: () => string): WorkoutLogEntry | null =>
  finishEntry(session, day.asks, { id: session.id ?? newId(), dayNumber, dayTitle: day.title }, session.lastTickAt ?? now);

/** Null for one that can't be read (the old list kept no day). */
export function readKept(raw: string): KeptWorkout | null {
  const day = parseTrainedDay(raw);
  const session = day && parseStoredSession(raw, day.fingerprint, day.asks);
  return session && { session, day };
}

/**
 * This page is behind: the workout went on, in another tab or on another phone,
 * with a program that Alişan saved after the page was loaded. Putting it on the
 * days as they are here would drop what was ticked on a new exercise. It is
 * left alone until the page has the new program.
 */
export function isBehind({ day }: KeptWorkout, days: readonly DayNow[]): boolean {
  const here = days[0]?.asOf;
  return here !== undefined && day.asOf !== undefined && day.asOf > here && !days.some((now) => now.print === day.fingerprint);
}

/** The ticks on the exercises that are still there; null when none of the work is. */
function carryOver({ session, day }: { session: WorkoutSession; day: TrainedDay }, asks: readonly RecordAsk[]): WorkoutSession | null {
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
    ticks: from.map((at, i) => (at < 0 ? 0 : ticksAs(session.ticks[at], day.asks[at], asks[i]))),
    skipped: from.map((at) => at >= 0 && session.skipped[at]),
    timer: null,
  };
  if (hasTicks(session) ? !hasTicks(next) : used.size === 0) return null;
  const at = from.indexOf(session.at);
  const open = asks.findIndex((_, i) => !isSettled(next, asks, i));
  return { ...next, at: at >= 0 ? at : Math.max(0, open) };
}

/** Where a workout's day may be now, the likeliest first: the same exercises further down or up, the same title, or the same place. */
function placesOf({ day }: KeptWorkout, dayNumber: number, days: readonly DayNow[]): number[] {
  return days
    .map((now, i) => ({ i, rank: Number(now.print === day.fingerprint) * 4 + Number(same(now.title, day.title)) * 2 + Number(i === dayNumber - 1) }))
    .filter(({ rank }) => rank > 0)
    .sort((a, b) => b.rank - a.rank)
    .map(({ i }) => i);
}

// ---------------------------------------------------------------------------
// The phone and the account

/**
 * Which versions of a workout's copy this phone has in its own state: every one
 * up to the last the account confirmed (or handed over), because each was
 * written by somebody who knew the one before; and what it sent since, which
 * may have arrived without an answer. Any other version is another phone's work.
 */
export interface KnownVersions {
  upTo: number;
  sent: readonly number[];
}

export const knowsVersion = (known: KnownVersions, changedAt: number): boolean => changedAt <= known.upTo || known.sent.includes(changedAt);

/**
 * The same was done in both, exercise by exercise (Alişan may have saved the
 * day in between). Two phones can give two changes the same moment when one's
 * clock is ahead.
 */
export function sameWork(a: KeptWorkout, b: KeptWorkout): boolean {
  const work = ({ session, day }: KeptWorkout) =>
    JSON.stringify(day.asks.flatMap(({ key }, i) => (session.ticks[i] || session.skipped[i] ? [[key, session.ticks[i], session.skipped[i]]] : [])).sort());
  return work(a) === work(b);
}

/** Two states of one training: for every exercise the one with more ticks, `first`'s when they are equal. */
function together(first: WorkoutSession, second: WorkoutSession, now: number): WorkoutSession {
  const from = first.ticks.map((n, i) => (second.ticks[i] > n ? second : first));
  const early = second.startedAt !== null && (first.startedAt === null || second.startedAt < first.startedAt) ? second : first;
  const later = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));
  return {
    ...first,
    id: early.id ?? first.id ?? second.id,
    startedAt: early.startedAt,
    baseMs: Math.max(stopwatchMs(first, now), stopwatchMs(second, now)),
    since: first.since !== null || second.since !== null ? now : null,
    lastTickAt: later(first.lastTickAt, second.lastTickAt),
    // Newer than both: neither of them ever takes its place again.
    changedAt: (later(first.changedAt, second.changedAt) ?? now) + 1,
    ticks: from.map((s, i) => s.ticks[i]),
    skipped: from.map((s, i) => s.skipped[i]),
    timer: first.timer && from[first.timer.position] === first ? first.timer : null,
    asked: first.asked || second.asked,
  };
}

interface Entry {
  one: StoredWorkout;
  /** Null for one of the old list: only the phone has those. */
  kept: KeptWorkout | null;
}

/** Both on the day as it is now (or, when it is gone, as they knew it), as one; null when nothing of the second fits there. */
function join(first: Entry, second: Entry, days: readonly DayNow[], now: number): Entry | null {
  const [a, b] = [first.kept!, second.kept!];
  const onto = (kept: KeptWorkout, day: { print: string; asks: readonly RecordAsk[] }) =>
    kept.day.fingerprint === day.print && kept.day.asks.length === day.asks.length
      ? { ...kept.session, ticks: kept.session.ticks.map((n, k) => ticksAs(n, kept.day.asks[k], day.asks[k])) }
      : carryOver(kept, day.asks);
  for (const i of placesOf(a, first.one.dayNumber, days)) {
    const [mine, theirs] = [onto(a, days[i]), onto(b, days[i])];
    if (!mine || !theirs) continue;
    const raw = serializeSession(together(mine, theirs, now), days[i].print, days[i]);
    return { one: { dayNumber: i + 1, raw }, kept: readKept(raw) };
  }
  // Its day is not here: on the newer one of the two days they know.
  const { day } = (b.day.asOf ?? 0) > (a.day.asOf ?? 0) ? b : a;
  const [mine, theirs] = [a, b].map((kept) => onto(kept, { print: day.fingerprint, asks: day.asks }));
  if (!mine || !theirs) return null;
  const raw = serializeSession(together(mine, theirs, now), day.fingerprint, day);
  return { one: { dayNumber: first.one.dayNumber, raw }, kept: readKept(raw) };
}

export interface Meeting {
  /** The program's days as they are now; none for a program that is not open. */
  days: readonly DayNow[];
  /** The ids of the workouts that are finished, as far as this phone knows. */
  finished: ReadonlySet<string>;
  /** The workouts with a change that is not on the account yet, and the versions there that this phone knows. */
  unsent: ReadonlyMap<string, KnownVersions>;
  now: number;
}

export interface Met {
  /** For takeUp, or closeForgotten. An untouched one of the phone is the same object. */
  workouts: StoredWorkout[];
  /** Went into another workout of the same day, or were deleted long ago: their own copies can go. */
  absorbed: { id: string; changedAt: number }[];
}

/**
 * What takes the place of a deleted workout (deletedSession) stays on the
 * account this long: a phone that still has the workout, and is not used every
 * day, learns from it that it is gone.
 */
const DELETED_FOR_MS = 90 * 24 * 3_600_000;

/**
 * What the phone keeps and what the account keeps, as one list.
 * - Finished already: dropped, wherever it is still unfinished.
 * - Only on one of them: it goes on.
 * - On both: the later change wins, so an undone set stays undone. Unless two
 *   phones went on separately (something waits here, and the account has a
 *   version this phone never saw): then the higher count per exercise, because
 *   a lost tick is worse than one too many.
 * - Deleted by the client, and that was the later change: gone.
 * - Two different ones of the same day: one workout, the earlier start, the
 *   higher count per exercise. Not one that was left alone for 12 hours: that
 *   was another training.
 */
export function meet(phone: readonly StoredWorkout[], account: readonly AccountWorkout[], { days, finished, unsent, now }: Meeting): Met {
  const idOf = ({ kept }: Entry) => kept?.session.id ?? null;
  const over = (entry: Entry) => finished.has(idOf(entry) ?? "");
  const read = (one: StoredWorkout): Entry => ({ one, kept: readKept(one.raw) });
  const entries = phone.map(read).filter((entry) => !over(entry));
  const mine = new Set(entries);

  for (const copy of account) {
    const theirs = read({ dayNumber: copy.dayNumber, raw: copy.raw });
    if (idOf(theirs) !== copy.id || over(theirs)) continue;
    const at = entries.findIndex((entry) => idOf(entry) === copy.id);
    if (at < 0) {
      entries.push(theirs);
      continue;
    }
    const known = unsent.get(copy.id);
    const ours = entries[at];
    const { changedAt } = ours.kept!.session;
    const newer = copy.changedAt > (changedAt ?? 0);
    const separate = known && !(copy.changedAt === changedAt ? sameWork(theirs.kept!, ours.kept!) : knowsVersion(known, copy.changedAt));
    if (separate) entries[at] = newer ? (join(theirs, ours, days, now) ?? theirs) : (join(ours, theirs, days, now) ?? ours);
    else if (newer) entries[at] = theirs;
  }

  const absorbed: Met["absorbed"] = [];
  const going = entries.filter(({ kept }) => {
    if (!kept?.session.id || worthKeeping(kept.session)) return true;
    const { id, changedAt } = kept.session;
    if (now - (changedAt ?? now) > DELETED_FOR_MS) absorbed.push({ id, changedAt: changedAt ?? now });
    return false;
  });
  const place = (entry: Entry) => (entry.kept && !isStale(entry.kept.session, now) ? (placesOf(entry.kept, entry.one.dayNumber, days)[0] ?? null) : null);
  const sameDay = (a: Entry, b: Entry) =>
    place(a) !== null &&
    place(a) === place(b) &&
    (a.kept!.day.fingerprint === b.kept!.day.fingerprint || same(a.kept!.day.title, b.kept!.day.title));
  const out: Entry[] = [];
  for (const entry of going) {
    // The phone itself keeps one workout per day: only one from elsewhere can be a second one.
    const at = out.findIndex((other) => !(mine.has(entry) && mine.has(other)) && sameDay(other, entry));
    const joined = at < 0 ? null : join(out[at], entry, days, now);
    if (!joined) {
      out.push(entry);
      continue;
    }
    for (const { kept } of [out[at], entry]) {
      const { id, changedAt } = kept!.session;
      if (id && id !== idOf(joined)) absorbed.push({ id, changedAt: changedAt ?? now });
    }
    out[at] = joined;
  }
  return { workouts: out.map((entry) => entry.one), absorbed };
}

// ---------------------------------------------------------------------------
// The program as it is now

export interface TakenUp {
  /** By day index. */
  sessions: Record<number, WorkoutSession>;
  /** Written down now: forgotten for 12 hours, or their day is gone. */
  closed: WorkoutLogEntry[];
}

export function takeUp(stored: readonly StoredWorkout[], days: readonly DayNow[], now: number, newId: () => string): TakenUp {
  const out: TakenUp = { sessions: {}, closed: [] };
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
    } else out.sessions[i] = session;
  }

  for (const { dayNumber, raw } of moved) {
    const kept = readKept(raw);
    if (!kept) continue;
    const place = placesOf(kept, dayNumber, days)
      .filter(free)
      .map((i) => ({ i, session: carryOver(kept, days[i].asks) }))
      .find(({ session }) => session !== null);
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
