import { addLocalDays, isValidTimeZone, resolveZonedDateTime, zonedDateTimeParts } from "@/lib/scheduling";
import type { Lang } from "@/lib/i18n";

export const FMS_STATUSES = ["booked", "cancelled", "completed", "no_show"] as const;
export type FmsStatus = typeof FMS_STATUSES[number];
export interface FmsSettings {
  timezone: string;
  fms_enabled: boolean;
  fms_days: number[];
  fms_window_start: string;
  fms_window_end: string;
  fms_slot_min: number;
  fms_min_notice_hours: number;
  fms_horizon_days: number;
}
export interface FmsBooking {
  id: string; created_at: string; full_name: string; email: string;
  starts_at: string; duration_min: number; visitor_timezone: string;
  preferred_language: Lang; status: FmsStatus; admin_note: string | null;
}
export interface FmsSlot { startsAt: string; durationMin: number }
export interface FmsSubmission {
  full_name: string; email: string; visitor_timezone: string; starts_at: string;
  consent: boolean; website: string; started_at: number;
}
export type FmsConfirmation = Pick<FmsBooking, "id" | "starts_at" | "duration_min" | "visitor_timezone">;

function minutes(value: string) {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(value)) return NaN;
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
}
const isWhole = (n: unknown, from: number, to: number): boolean => Number.isInteger(n) && (n as number) >= from && (n as number) <= to;
/** What is wrong with the settings, so that the page can say it; null when they can be saved. */
export type FmsProblem = "timezone" | "days" | "length" | "order" | "fit" | "notice" | "ahead";
export function fmsSettingsProblem(s: FmsSettings): FmsProblem | null {
  if (!s || typeof s.timezone !== "string" || !isValidTimeZone(s.timezone) || typeof s.fms_enabled !== "boolean") return "timezone";
  if (!Array.isArray(s.fms_days) || s.fms_days.length === 0 || !s.fms_days.every(d => isWhole(d, 1, 7)) || new Set(s.fms_days).size !== s.fms_days.length) return "days";
  if (!isWhole(s.fms_slot_min, 5, 180) || s.fms_slot_min % 5 !== 0) return "length";
  const span = minutes(s.fms_window_end) - minutes(s.fms_window_start);
  if (!(span > 0)) return "order";
  if (span % s.fms_slot_min !== 0) return "fit";
  if (!isWhole(s.fms_min_notice_hours, 0, 720)) return "notice";
  return isWhole(s.fms_horizon_days, 1, 90) ? null : "ahead";
}
export const validFmsSettings = (s: FmsSettings): boolean => fmsSettingsProblem(s) === null;

/** Resolve each day's wall-clock slot independently; never add 24h to UTC. */
export function generateFmsSlots(settings: FmsSettings, booked: Pick<FmsBooking, "starts_at" | "duration_min">[], now = new Date()): FmsSlot[] {
  if (!validFmsSettings(settings) || !settings.fms_enabled) return [];
  const today = zonedDateTimeParts(now, settings.timezone).date;
  const notice = now.getTime() + settings.fms_min_notice_hours * 3_600_000;
  const result: FmsSlot[] = [];
  for (let day = 0; day < settings.fms_horizon_days; day++) {
    const date = addLocalDays(today, day);
    const isoDay = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
    if (!settings.fms_days.includes(isoDay)) continue;
    for (let min = minutes(settings.fms_window_start); min + settings.fms_slot_min <= minutes(settings.fms_window_end); min += settings.fms_slot_min) {
      const time = `${Math.floor(min / 60).toString().padStart(2, "0")}:${(min % 60).toString().padStart(2, "0")}`;
      const resolved = resolveZonedDateTime({ date, time }, settings.timezone, "reject");
      if (!resolved.ok) continue; // Skip nonexistent/ambiguous local times, never shift them.
      const start = Date.parse(resolved.startsAt), end = start + settings.fms_slot_min * 60_000;
      if (start < notice) continue;
      // Ensure the whole call fits before the local window end across DST too.
      const localEnd = zonedDateTimeParts(end, settings.timezone);
      if (localEnd.date !== date || minutes(localEnd.time) > minutes(settings.fms_window_end)) continue;
      if (booked.some(b => start < Date.parse(b.starts_at) + b.duration_min * 60_000 && end > Date.parse(b.starts_at))) continue;
      result.push({ startsAt: resolved.startsAt, durationMin: settings.fms_slot_min });
    }
  }
  return result;
}

export function validFmsSubmission(input: FmsSubmission, now = Date.now()): boolean {
  return !!input && typeof input.full_name === "string" && input.full_name.trim().length > 0 && input.full_name.trim().length <= 120
    && typeof input.email === "string" && input.email.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.email.trim())
    && typeof input.visitor_timezone === "string" && isValidTimeZone(input.visitor_timezone)
    && typeof input.starts_at === "string" && input.starts_at.length <= 40 && Number.isFinite(Date.parse(input.starts_at))
    && input.consent === true && typeof input.website === "string" && input.website.trim() === ""
    && Number.isFinite(input.started_at) && input.started_at > 0 && now - input.started_at >= 2500;
}

// ---------------------------------------------------------------------------
// Public booking labels: English reads 12-hour times ("1:30 PM"), Turkish
// 24-hour ("13:30"), always in the visitor's zone and without the year. The
// dashboard keeps scheduling.formatZonedDateTime (24-hour, with the zone).

const NBSP = " ";

/** "1:30 PM" (EN) / "13:30" (TR). The space before AM/PM never breaks. */
export function bookingTimeLabel(instant: string | number | Date, timeZone: string, lang: Lang): string {
  const date = new Date(instant);
  if (lang === "tr") {
    return new Intl.DateTimeFormat("tr", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  }
  // Engines differ: a plain, a no-break or a narrow no-break space before AM/PM.
  return new Intl.DateTimeFormat("en", { timeZone, hour: "numeric", minute: "2-digit", hour12: true })
    .format(date)
    .replace(/[\s ]+(?=[AP]M)/i, NBSP);
}

/** "Tue, Dec 1" / "1 Ara Sal"; long: "Tuesday, December 1" / "1 Aralık Salı". */
export function bookingDateLabel(
  instant: string | number | Date,
  timeZone: string,
  lang: Lang,
  style: "short" | "long" = "short",
): string {
  return new Intl.DateTimeFormat(lang, { timeZone, weekday: style, month: style, day: "numeric" }).format(new Date(instant));
}

/** "Tue, Dec 1 · 1:30 PM"; long (inside a sentence): "Tuesday, December 1, 1:30 PM". */
export function bookingWhen(
  instant: string | number | Date,
  timeZone: string,
  lang: Lang,
  style: "short" | "long" = "short",
): string {
  const date = bookingDateLabel(instant, timeZone, lang, style);
  const time = bookingTimeLabel(instant, timeZone, lang);
  return style === "long" ? `${date}, ${time}` : `${date} · ${time}`;
}

export type DayPart = "morning" | "afternoon" | "evening";
/** One open day in the visitor's own zone: "Fri", "25", "Dec", and its times by the part of the day. */
export interface BookingDay {
  date: string;
  weekday: string;
  day: string;
  month: string;
  parts: { part: DayPart; slots: FmsSlot[] }[];
}

/** Only days with a free time; a part of the day without one is left out. Every slot is on the visitor's own day. */
export function bookingDays(slots: readonly FmsSlot[], timeZone: string, lang: Lang): BookingDay[] {
  const write = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, { timeZone, ...options });
  const [weekday, day, month] = [write({ weekday: "short" }), write({ day: "numeric" }), write({ month: "short" })];
  const days = new Map<string, BookingDay>();
  for (const slot of slots) {
    const at = new Date(slot.startsAt);
    const { date, time } = zonedDateTimeParts(at, timeZone);
    let one = days.get(date);
    if (!one) days.set(date, (one = { date, weekday: weekday.format(at), day: day.format(at), month: month.format(at), parts: [] }));
    const hour = Number(time.slice(0, 2));
    const part: DayPart = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
    const here = one.parts.find((p) => p.part === part);
    if (here) here.slots.push(slot);
    else one.parts.push({ part, slots: [slot] });
  }
  return [...days.values()];
}

const CALENDAR_TEXT = {
  en: { title: "Free call with Alişan", details: "Alişan will email you a Google Meet link before the call." },
  tr: { title: "Alişan ile ücretsiz görüşme", details: "Alişan görüşmeden önce Google Meet bağlantısını sana e-postayla gönderecek." },
} as const;

/**
 * "Add to Google Calendar": Google's event template link with UTC start/end
 * (the calendar shows it in the visitor's own zone). Text is %20-encoded and
 * the "/" between the two dates stays literal, as Google documents it.
 */
export function googleCalendarUrl(booking: FmsConfirmation, lang: Lang): string {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const start = new Date(booking.starts_at);
  const end = new Date(start.getTime() + booking.duration_min * 60_000);
  const text = CALENDAR_TEXT[lang === "tr" ? "tr" : "en"];
  return "https://calendar.google.com/calendar/render?action=TEMPLATE"
    + `&text=${encodeURIComponent(text.title)}`
    + `&dates=${stamp(start)}/${stamp(end)}`
    + `&details=${encodeURIComponent(text.details)}`;
}

/** UTC VEVENT: calendar clients convert the instant to their own timezone. */
export function fmsCalendar(booking: FmsConfirmation, lang: Lang, now = new Date()): string {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const start = new Date(booking.starts_at), end = new Date(start.getTime() + booking.duration_min * 60_000);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Train with Alisan//FMS//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${booking.id}@trainwithalisan`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${lang === "tr" ? "Alişan ile ücretsiz görüşme" : "Free call with Alisan"}`,
    `DESCRIPTION:${lang === "tr" ? "Alişan görüşmeden önce Google Meet bağlantısını sana e-postayla gönderecek." : "Alisan will email you a Google Meet link before the call."}`,
    "STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR"];
  // RFC 5545 folding counts UTF-8 bytes, not JavaScript characters.
  return lines.map(line => {
    let output = "", chunk = "";
    for (const char of line) {
      if (new TextEncoder().encode(chunk + char).length > 75) { output += chunk + "\r\n"; chunk = " "; }
      chunk += char;
    }
    return output + chunk;
  }).join("\r\n") + "\r\n";
}
