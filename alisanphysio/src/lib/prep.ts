import { isValidTimeZone } from "@/lib/scheduling";

/**
 * The post-booking prep flow (pure, so the Node tests and the browser share
 * one rule). After a free call is booked, "Answer now" stores the booking's
 * contact details in sessionStorage and opens /assessment?prep=1, which
 * prefills name + email from it. Nothing personal ever goes into the URL.
 *
 * sessionStorage contract, key "twa-prep":
 *   JSON { name: string, email: string, startsAt: ISO instant, timezone: IANA zone }
 * Written by the booking widget, read (and validated) by the assessment form,
 * removed after a successful assessment submit.
 */
export const PREP_STORAGE_KEY = "twa-prep";

export interface PrepDetails {
  name: string;
  email: string;
  /** The booked call's start (ISO instant, UTC). */
  startsAt: string;
  /** The visitor's IANA time zone the call was booked in. */
  timezone: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function serializePrepDetails(details: PrepDetails): string {
  const { name, email, startsAt, timezone } = details;
  return JSON.stringify({ name, email, startsAt, timezone });
}

/**
 * The stored details, or null when they are missing, malformed, or the call
 * has already started (nothing left to prepare). Extra keys are dropped.
 */
export function parsePrepDetails(raw: string | null | undefined, now: Date = new Date()): PrepDetails | null {
  if (typeof raw !== "string" || !raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.name !== "string" || typeof v.email !== "string") return null;
  if (typeof v.startsAt !== "string" || typeof v.timezone !== "string") return null;
  const name = v.name.trim();
  const email = v.email.trim();
  const starts = Date.parse(v.startsAt);
  if (!name || name.length > 120) return null;
  if (email.length > 254 || !EMAIL_RE.test(email)) return null;
  if (!Number.isFinite(starts) || starts < now.getTime()) return null;
  if (!isValidTimeZone(v.timezone)) return null;
  return { name, email, startsAt: v.startsAt, timezone: v.timezone };
}

/** `?prep=1` (and nothing else) switches the assessment into prep mode. */
export function isPrepParam(value: string | string[] | undefined): boolean {
  const first = Array.isArray(value) ? value[0] : value;
  return first === "1";
}

/** Name and email from the booking; everything else stays as it is. No prep: the same object. */
export function prefillFromPrep<T extends { full_name: string; email: string }>(values: T, prep: PrepDetails | null): T {
  if (!prep) return values;
  return { ...values, full_name: prep.name, email: prep.email };
}

// ---------------------------------------------------------------------------
// Admin: which assessment request holds a booking's prep answers. No schema
// link exists, so they are matched by email (case-insensitive, trimmed) and
// time: the request was created between 1 day before the booking was made
// and the call's start.

export const PREP_WINDOW_BEFORE_MS = 24 * 60 * 60 * 1000;

const normEmail = (email: string) => email.trim().toLowerCase();

interface PrepBookingRef {
  email: string;
  created_at: string;
  starts_at: string;
}

interface PrepRequestRef {
  email: string;
  created_at: string;
}

function inPrepWindow(booking: PrepBookingRef, request: PrepRequestRef): boolean {
  if (normEmail(booking.email) !== normEmail(request.email)) return false;
  const created = Date.parse(request.created_at);
  const opens = Date.parse(booking.created_at) - PREP_WINDOW_BEFORE_MS;
  const closes = Date.parse(booking.starts_at);
  return Number.isFinite(created) && created >= opens && created <= closes;
}

/** The booking's prep answers: the most recent matching request, or null. */
export function findPrepRequest<R extends PrepRequestRef>(booking: PrepBookingRef, requests: readonly R[]): R | null {
  let best: R | null = null;
  for (const request of requests) {
    if (!inPrepWindow(booking, request)) continue;
    if (!best || Date.parse(request.created_at) > Date.parse(best.created_at)) best = request;
  }
  return best;
}

/** The free call a request prepares for: the soonest matching booking, or null. */
export function findPrepBooking<B extends PrepBookingRef>(request: PrepRequestRef, bookings: readonly B[]): B | null {
  let best: B | null = null;
  for (const booking of bookings) {
    if (!inPrepWindow(booking, request)) continue;
    if (!best || Date.parse(booking.starts_at) < Date.parse(best.starts_at)) best = booking;
  }
  return best;
}
