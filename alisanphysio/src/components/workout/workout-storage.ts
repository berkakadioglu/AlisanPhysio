/**
 * The ONLY place workout mode touches localStorage (tests/workout-ui.test.cjs
 * guards this). Sessions and the log stay on the client's own phone; nothing
 * is sent to the server (round 3 uploads the log entries as they are).
 *
 * - A null (or empty) scope is the staff "view as client" preview: storage is
 *   never touched at all, everything lives in memory only.
 * - Keys come from lib/workout: `twa-workout:v2:<scope>:<day>` (one running
 *   session per day) and `twa-workout-log:v1:<scope>` (the finished workouts,
 *   newest first, at most 30). The scope is the program id (dashboard) or a
 *   hash of the link token (lib/workout-scope), never the token itself. The
 *   session value holds positions only (serializeSession).
 * - Round 1's `twa-workout:v1:` sessions are ignored and removed.
 * - Every call is wrapped: Safari private mode, a full quota or blocked site
 *   data only mean nothing is kept. A session that can't be used (another
 *   version, another day, broken, finished) is removed silently.
 * - The programme view's notes fold keeps one value here too:
 *   `twa-notes-seen:v1:<scope>` (lib/day-list), the hash of the notes text
 *   last seen before a day was opened. Same scope, same null rule.
 */
import { notesSeenKey } from "@/lib/day-list";
import {
  LEGACY_WORKOUT_PREFIX,
  parseLog,
  parseStoredSession,
  serializeLog,
  serializeSession,
  workoutLogKey,
  workoutStorageKey,
  type ExerciseAsk,
  type WorkoutLogEntry,
  type WorkoutSession,
} from "@/lib/workout";

/** The browser's localStorage, or null (server, blocked, or the accessor throws). */
function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The stored session for this day, or null (an unusable one is removed). Never throws. */
export function readStoredWorkout(
  scope: string | null,
  dayNumber: number,
  fingerprint: string,
  asks: readonly ExerciseAsk[],
): WorkoutSession | null {
  if (!scope) return null;
  const store = storage();
  if (!store) return null;
  const key = workoutStorageKey(scope, dayNumber);
  try {
    const raw = store.getItem(key);
    if (raw === null) return null;
    const session = parseStoredSession(raw, fingerprint, asks);
    if (!session) store.removeItem(key);
    return session;
  } catch {
    return null;
  }
}

/** Keep this day's running session (positions only). Never throws. */
export function writeStoredWorkout(scope: string | null, dayNumber: number, session: WorkoutSession, fingerprint: string): void {
  if (!scope) return;
  const store = storage();
  if (!store) return;
  try {
    store.setItem(workoutStorageKey(scope, dayNumber), serializeSession(session, fingerprint));
  } catch {
    /* quota or private mode: the workout still runs, it just isn't kept */
  }
}

/** Forget this day's session (Finish, Discard, auto-close). Never throws. */
export function removeStoredWorkout(scope: string | null, dayNumber: number): void {
  if (!scope) return;
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(workoutStorageKey(scope, dayNumber));
  } catch {
    /* nothing to do */
  }
}

/** The program's log, newest first ([] when there is none or it is broken). Never throws. */
export function readWorkoutLog(scope: string | null): WorkoutLogEntry[] {
  if (!scope) return [];
  const store = storage();
  if (!store) return [];
  try {
    return parseLog(store.getItem(workoutLogKey(scope)));
  } catch {
    return [];
  }
}

/** Keep the program's log (the caller builds it with lib/workout's addLogEntry). Never throws. */
export function writeWorkoutLog(scope: string | null, log: readonly WorkoutLogEntry[]): void {
  if (!scope) return;
  const store = storage();
  if (!store) return;
  try {
    store.setItem(workoutLogKey(scope), serializeLog(log));
  } catch {
    /* quota or private mode: the entry just isn't kept */
  }
}

/** The notes hash kept by writeNotesSeen, or null (none, a null scope, blocked storage). Never throws. */
export function readNotesSeen(scope: string | null): string | null {
  if (!scope) return null;
  const store = storage();
  if (!store) return null;
  try {
    return store.getItem(notesSeenKey(scope));
  } catch {
    return null;
  }
}

/** Remember that these notes were seen (a day was opened from the list). Never throws. */
export function writeNotesSeen(scope: string | null, hash: string): void {
  if (!scope) return;
  const store = storage();
  if (!store) return;
  try {
    store.setItem(notesSeenKey(scope), hash);
  } catch {
    /* quota or private mode: the notes just show in full next time */
  }
}

/**
 * Remove every round 1 (`twa-workout:v1:`) session, of any scope. Not for a
 * null scope: view-as-client changes nothing in storage. Never throws.
 */
export function removeLegacyWorkouts(scope: string | null): void {
  if (!scope) return;
  const store = storage();
  if (!store) return;
  try {
    const legacy: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key && key.startsWith(LEGACY_WORKOUT_PREFIX)) legacy.push(key);
    }
    for (const key of legacy) store.removeItem(key);
  } catch {
    /* nothing to do */
  }
}
