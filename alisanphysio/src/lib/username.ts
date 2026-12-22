/**
 * Clients' usernames, the first part of their address on the site. The same
 * rules live in migration 0024 (which has the last word): both are tested with
 * tests/fixtures/usernames.json.
 */

export const USERNAME_MAX = 60;
const USERNAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;

/**
 * Addresses of the site itself, today's and likely ones. A username always has
 * a hyphen, so only names with one can meet. Same list as
 * public.username_is_reserved.
 */
export const RESERVED_USERNAMES: readonly string[] = [
  "about-us",
  "apple-icon",
  "contact-us",
  "forgot-password",
  "free-call",
  "how-it-works",
  "log-in",
  "log-out",
  "membership-inactive",
  "opengraph-image",
  "privacy-policy",
  "reset-password",
  "sign-in",
  "sign-out",
  "sign-up",
  "terms-of-use",
  "train-with-alisan",
  "twitter-image",
  "well-known",
  "zz-preview",
];

/** The database's format check. */
export function hasUsernameFormat(value: unknown): value is string {
  return typeof value === "string" && value.length >= 3 && value.length <= USERNAME_MAX && USERNAME_RE.test(value);
}

export function isUsername(value: unknown): value is string {
  return hasUsernameFormat(value) && !RESERVED_USERNAMES.includes(value);
}

const LETTERS: Record<string, string> = {
  // Turkish first
  ı: "i", İ: "I", ğ: "g", Ğ: "G", ş: "s", Ş: "S", ç: "c", Ç: "C", ö: "o", Ö: "O", ü: "u", Ü: "U",
  // Letters that taking the accent off does not change
  ø: "o", Ø: "O", ł: "l", Ł: "L", đ: "d", Đ: "D", ð: "d", Ð: "D",
  æ: "ae", Æ: "ae", œ: "oe", Œ: "oe", ß: "ss", ẞ: "ss", þ: "th", Þ: "th",
};

/** "Berka Kadıoğlu" is berka-kadioglu. Can be one word, or empty (a name in another script). */
export function usernameFromName(name: string | null | undefined): string {
  return (name ?? "")
    .replace(/[ıİğĞşŞçÇöÖüÜøØłŁđĐðÐæÆœŒßẞþÞ]/g, (letter) => LETTERS[letter])
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’`´]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, USERNAME_MAX);
}

/** The first free username for a name: berka-kadioglu, berka-kadioglu-2; a single word starts at madonna-1. */
export function freeUsername(name: string, isTaken: (username: string) => boolean): string {
  const base = usernameFromName(name) || "client";
  let candidate = base.replace(/-+$/, "");
  if (!candidate.includes("-")) candidate = `${candidate.slice(0, 58)}-1`;
  for (let n = 2; RESERVED_USERNAMES.includes(candidate) || isTaken(candidate); n++) {
    candidate = `${base.slice(0, USERNAME_MAX - 1 - String(n).length).replace(/-+$/, "")}-${n}`;
  }
  return candidate;
}
