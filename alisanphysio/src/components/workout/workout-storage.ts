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
 * - `twa-outbox:v1:<client>` is what the server does not have yet (lib/outbox),
 *   `twa-copies:v1:<client>` which versions on the account this phone has.
 * - `twa-daily:v1:<scope>` is the daily routine of the last days (lib/daily). The
 *   scope is the client's id, because a day is a day in whichever program;
 *   without an account it is the program's own place, as above.
 * - A session the old list left behind (v2) is read once and moves to v3 with
 *   its next save; round 1's `twa-workout:v1:` sessions are removed.
 * - Every call is wrapped: Safari private mode, a full quota or blocked site
 *   data only mean nothing is kept. What a stored session is worth today is
 *   decided by lib/workout-keep.
 */
import { copiesKey, outboxKey, parseCopies, parseOutbox, serializeOutbox, type KnownCopies } from "@/lib/outbox";
import { mergeChecks, parseChecks, type DailyCheck } from "@/lib/daily";
import type { RecordItem } from "@/lib/records";
import {
  LEGACY_WORKOUT_PREFIX,
  parseLog,
  serializeLog,
  WORKOUT_STORAGE_VERSION,
  workoutLogKey,
  workoutStorageKey,
  type WorkoutLogEntry,
} from "@/lib/workout";
import type { StoredWorkout } from "@/lib/workout-keep";

/** The old list's session format, still read. */
const LIST_VERSION = 2;

/** The keys of a program's running workouts, without the day number. */
const sessionPrefix = (scope: string, version: number) => workoutStorageKey(scope, 0, version).slice(0, -1);

/** The browser's localStorage, or null (server, blocked, or the accessor throws). */
function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Every running workout of this program on the phone, as it was written. Never throws. */
export function readStoredWorkouts(scope: string | null): StoredWorkout[] {
  if (!scope) return [];
  const store = storage();
  if (!store) return [];
  const found = new Map<number, string>();
  try {
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
    for (const version of [LIST_VERSION, WORKOUT_STORAGE_VERSION]) {
      const prefix = sessionPrefix(scope, version);
      for (const key of keys) {
        const dayNumber = key?.startsWith(prefix) ? Number(key.slice(prefix.length)) : 0;
        const raw = dayNumber >= 1 ? store.getItem(key!) : null;
        if (raw !== null) found.set(dayNumber, raw);
      }
    }
  } catch {
    /* what could be read */
  }
  return [...found].map(([dayNumber, raw]) => ({ dayNumber, raw })).sort((x, y) => x.dayNumber - y.dayNumber);
}

/** Keep a day's running workout (lib/workout's serializeSession); false when the phone did not take it. Never throws. */
export function writeStoredWorkout(scope: string | null, dayNumber: number, raw: string): boolean {
  if (!scope || forgotten.has(scope)) return false;
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(workoutStorageKey(scope, dayNumber), raw);
    store.removeItem(workoutStorageKey(scope, dayNumber, LIST_VERSION));
    return true;
  } catch {
    return false;
  }
}

/** Whether this change of the storage (another tab made it) is about these programs' workouts. */
export function isWorkoutKey(key: string | null, scopes: readonly string[]): boolean {
  if (key === null) return true;
  return scopes.some((scope) => key === workoutLogKey(scope) || key.startsWith(sessionPrefix(scope, WORKOUT_STORAGE_VERSION)));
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

export const dailyKey = (scope: string): string => `twa-daily:v1:${scope}`;

/** The page with the routine is open (again): it may be written once more. */
export const openDaily = (scope: string | null): void => void (scope && forgotten.delete(scope));

/** The days of the routine on this phone, newest first ([] when there are none). Never throws. */
export function readDaily(scope: string | null): DailyCheck[] {
  if (!scope) return [];
  try {
    return parseChecks(storage()?.getItem(dailyKey(scope)));
  } catch {
    return [];
  }
}

/** Puts these days with those on the phone, where another tab may have a later one. Gives back what stands there now. Never throws. */
export function writeDaily(scope: string | null, checks: readonly DailyCheck[]): DailyCheck[] {
  const all = mergeChecks(checks, readDaily(scope));
  if (!scope || forgotten.has(scope)) return all;
  try {
    storage()?.setItem(dailyKey(scope), JSON.stringify(all));
  } catch {
    /* private mode, full: the page alone knows it */
  }
  return all;
}

/** Signed out: the page on its way out must not save its running workout once more. */
const forgotten = new Set<string>();

/** What waits to be sent for this client; null when the browser keeps nothing. Never throws. */
export function readOutbox(clientId: string): RecordItem[] | null {
  const store = storage();
  if (!store) return null;
  try {
    return parseOutbox(store.getItem(outboxKey(clientId)));
  } catch {
    return null;
  }
}

/** Keep the waiting list; false when the browser refused. Never throws. */
export function writeOutbox(clientId: string, items: readonly RecordItem[]): boolean {
  const store = storage();
  if (!store) return false;
  try {
    if (items.length) store.setItem(outboxKey(clientId), serializeOutbox(items));
    else store.removeItem(outboxKey(clientId));
    return true;
  } catch {
    return false;
  }
}

/** Which version of each unfinished workout's copy this phone has. Never throws. */
export function readCopies(clientId: string): KnownCopies {
  try {
    return parseCopies(storage()?.getItem(copiesKey(clientId)));
  } catch {
    return {};
  }
}

/** Null forgets them. Never throws. */
export function writeCopies(clientId: string, copies: KnownCopies | null): void {
  try {
    if (copies) storage()?.setItem(copiesKey(clientId), JSON.stringify(copies));
    else storage()?.removeItem(copiesKey(clientId));
  } catch {
    /* the page alone knows it */
  }
}

/**
 * Signing out: this client's workouts leave the phone (`scopes` are their
 * programs). What could not be sent stays in the waiting list, under their own
 * name, and goes out when they sign in again. Never throws.
 */
export function forgetWorkouts(scopes: readonly string[], client: string | null = null): void {
  const store = storage();
  if (!store) return;
  for (const scope of scopes) forgotten.add(scope);
  if (client) {
    // Their daily routine too: what was not sent waits in the list under their name.
    forgotten.add(client);
    try {
      store.removeItem(dailyKey(client));
    } catch {
      /* nothing to do */
    }
  }
  try {
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((key): key is string => key !== null);
    for (const scope of scopes) {
      const log = workoutLogKey(scope);
      const days = [WORKOUT_STORAGE_VERSION, LIST_VERSION].map((version) => sessionPrefix(scope, version));
      for (const key of keys) if (key === log || days.some((prefix) => key.startsWith(prefix))) store.removeItem(key);
    }
  } catch {
    /* nothing to do */
  }
}

/**
 * Remove every round 1 (`twa-workout:v1:`) session, of any scope. Not for a
 * null scope: view-as-client changes nothing in storage. Never throws.
 */
export function removeLegacyWorkouts(scope: string | null): void {
  if (!scope) return;
  // The program is opened (again): it may be written once more.
  forgotten.delete(scope);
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
