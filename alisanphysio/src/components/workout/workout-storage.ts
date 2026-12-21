/**
 * The ONLY place the workout deck touches localStorage (tests/workout-ui.test.cjs
 * guards this). The phone is the first place of every session and record.
 *
 * - A null (or empty) scope is the staff "view as client" preview: storage is
 *   never touched at all, everything lives in memory only.
 * - Keys come from lib/workout: `twa-workout:v3:<scope>:<day>` (the running
 *   session of a day) and `twa-workout-log:v1:<scope>` (the finished workouts,
 *   newest first). The scope is the program id (dashboard) or a hash of the
 *   link token (lib/workout-scope), never the token itself.
 * - A session the old list left behind (v2) is read once and moves to v3 with
 *   its next save; round 1's `twa-workout:v1:` sessions are removed.
 * - Every call is wrapped: Safari private mode, a full quota or blocked site
 *   data only mean nothing is kept. A session that can't be used (another
 *   version, another day, broken, finished) is removed silently.
 */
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

/** The old list's session format, still read. */
const LIST_VERSION = 2;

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
  try {
    for (const key of [workoutStorageKey(scope, dayNumber), workoutStorageKey(scope, dayNumber, LIST_VERSION)]) {
      const raw = store.getItem(key);
      if (raw === null) continue;
      const session = parseStoredSession(raw, fingerprint, asks);
      if (session) return session;
      store.removeItem(key);
    }
    return null;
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
    store.removeItem(workoutStorageKey(scope, dayNumber, LIST_VERSION));
  } catch {
    /* quota or private mode: the workout still runs, it just isn't kept */
  }
}

/** Forget this day's session (Finish, auto-close). Never throws. */
export function removeStoredWorkout(scope: string | null, dayNumber: number): void {
  if (!scope) return;
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(workoutStorageKey(scope, dayNumber));
    store.removeItem(workoutStorageKey(scope, dayNumber, LIST_VERSION));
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
