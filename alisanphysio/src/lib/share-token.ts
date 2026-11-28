import { randomBytes } from "node:crypto";

/**
 * A new private-link token: 32 cryptographically random bytes, base64url
 * (43 characters, no padding). Server only (node:crypto); the database CHECK
 * on programs.share_token accepts exactly this alphabet.
 */
export function newShareToken(): string {
  return randomBytes(32).toString("base64url");
}
