/**
 * The ONLY place workout mode touches localStorage (tests/workout-ui.test.cjs
 * guards this). The session stays on the client's own phone; nothing is sent
 * to the server.
 *
 * - A null (or empty) scope is the staff "view as client" preview: storage is
 *   never touched at all, the session lives in memory only.
 * - The key is lib/workout's `twa-workout:v1:<scope>:<day>`, where the scope is
 *   the program id (dashboard) or a hash of the link token (lib/workout-scope),
 *   never the token itself. The value holds positions only (serializeSession).
 * - Every call is wrapped: Safari private mode, a full quota or blocked site
 *   data only mean nothing is kept. An entry that can't be used (another
 *   version, another day, too old, broken, finished) is removed silently.
 */
import { parseStoredSession, serializeSession, workoutStorageKey, type WorkoutSession } from "@/lib/workout";

/** The browser's localStorage, or null (server, blocked, or the accessor throws). */
function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The stored session for this day, or null. Never throws. */
export function readStoredSession(
  scope: string | null,
  dayNumber: number,
  check: { fingerprint: string; total: number; now: number },
): WorkoutSession | null {
  if (!scope) return null;
  const store = storage();
  if (!store) return null;
  const key = workoutStorageKey(scope, dayNumber);
  try {
    const raw = store.getItem(key);
    if (raw === null) return null;
    const session = parseStoredSession(raw, check);
    if (!session) store.removeItem(key);
    return session;
  } catch {
    return null;
  }
}

/** Keep the session for this day (positions only). Never throws. */
export function writeStoredSession(
  scope: string | null,
  dayNumber: number,
  session: WorkoutSession,
  fingerprint: string,
): void {
  if (!scope) return;
  const store = storage();
  if (!store) return;
  try {
    store.setItem(workoutStorageKey(scope, dayNumber), serializeSession(session, fingerprint));
  } catch {
    /* quota or private mode: the workout still runs, it just isn't kept */
  }
}

/** Forget this day's session (Start over, or the finish screen). Never throws. */
export function removeStoredSession(scope: string | null, dayNumber: number): void {
  if (!scope) return;
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(workoutStorageKey(scope, dayNumber));
  } catch {
    /* nothing to do */
  }
}
