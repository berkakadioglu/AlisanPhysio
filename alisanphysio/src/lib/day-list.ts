/**
 * The programme view's day list (components/programme-view), pure: which
 * screen the address asks for, the address of a screen, a day card's status
 * line and the "notes seen" memory of Alişan's notes fold. No React, no DOM,
 * no storage: components/workout/workout-storage reads and writes the key.
 *
 * Screens: a programme with 2+ days opens on the list of its days (no `day`
 * in the address); `?day=N` (the 1-based day NUMBER, never an id: day ids
 * change on every Save) is that day's screen. A programme with one day (or
 * none) has no list: it always shows its day.
 */
import type { WorkoutLogEntry } from "@/lib/workout";

/** `?day=2` → index 1. Missing, malformed or out of range → null: the day list. */
export function dayIndexOrList(param: string | string[] | null | undefined, count: number): number | null {
  const value = Array.isArray(param) ? param[0] : param;
  if (!value || !/^[1-9]\d{0,2}$/.test(value)) return null;
  const index = Number(value) - 1;
  return index < count ? index : null;
}

/** The screen to show: the one day of a 0/1-day programme; for 2+ days the asked day, else null (the list). */
export function screenDay(dayCount: number, asked: number | null | undefined): number | null {
  if (dayCount <= 1) return 0;
  return typeof asked === "number" && Number.isInteger(asked) && asked >= 0 && asked < dayCount ? asked : null;
}

/**
 * The address of a screen, as path + query + hash: `?day=N` for a day, no
 * `day` for the list. Every other query parameter and the hash stay.
 */
export function screenHref(href: string, index: number | null): string {
  const url = new URL(href);
  if (index === null) url.searchParams.delete("day");
  else url.searchParams.set("day", String(index + 1));
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * A day card's one status line:
 * - unknown: the phone's storage is not read yet (server render, first paint);
 *   the line is reserved but empty, so the cards keep their height,
 * - running: "In progress" and the strip's fraction (wins over the log),
 * - last: "Last done <when>" from the newest log entry,
 * - never: "Not done yet".
 */
export type DayCardStatus =
  | { kind: "unknown" }
  | { kind: "running"; fraction: number }
  | { kind: "last"; entry: WorkoutLogEntry }
  | { kind: "never" };

export function dayCardStatus({
  ready,
  running,
  fraction,
  last,
}: {
  ready: boolean;
  running: boolean;
  fraction: number;
  last: WorkoutLogEntry | null;
}): DayCardStatus {
  if (!ready) return { kind: "unknown" };
  if (running) return { kind: "running", fraction: Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0)) };
  if (last) return { kind: "last", entry: last };
  return { kind: "never" };
}

/** twa-notes-seen:v1:<scope>: the hash of the notes text this device saw before opening a day. */
export function notesSeenKey(scope: string): string {
  return `twa-notes-seen:v1:${scope}`;
}

/**
 * A short hash of the notes text (FNV-1a, 32 bit, 8 hex characters): edited
 * notes get another value, so they show in full again. Line endings and
 * the outer whitespace do not count.
 */
export function notesHash(notes: string | null | undefined): string {
  const text = (notes ?? "").replace(/\r\n?/g, "\n").trim();
  let h = 0x811c9dc5;
  for (let k = 0; k < text.length; k++) {
    h ^= text.charCodeAt(k);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
