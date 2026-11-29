/**
 * Server-side only (node:crypto, so it can't be bundled for the browser): the
 * private link page's workout storage scope. Workout mode keeps its progress
 * in the phone's localStorage under twa-workout:v2:<scope>:<day> (the running
 * session) and twa-workout-log:v1:<scope> (the finished workouts), both built
 * in lib/workout; on /p/<token> the scope is the first 16 hex characters of
 * SHA-256(token), so the token itself never lands in the browser's storage.
 */
import { createHash } from "node:crypto";

export function workoutScopeForToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex").slice(0, 16);
}
