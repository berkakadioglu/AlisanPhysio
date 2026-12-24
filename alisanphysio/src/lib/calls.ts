/**
 * Alişan's side of the free calls: what is next, what is to be answered, the
 * invitation and the emails he sends (in the visitor's own language), and what
 * his hours mean where most callers are. Pure; app/admin/fms draws it.
 */
import { placeName } from "@/lib/booking-places";
import { CLIENT_LINK_ORIGIN } from "@/lib/brand";
import { bookingTimeLabel, bookingWhen, type FmsBooking, type FmsSettings } from "@/lib/fms";
import type { Lang } from "@/lib/i18n";
import { addLocalDays, resolveZonedDateTime, zonedDateTimeParts } from "@/lib/scheduling";
import { daysBetween } from "@/lib/week";

/** A booking as the page reads it; before migration 0028 nobody knows about invitations. */
export interface Call extends FmsBooking {
  invited_at?: string | null;
}

const endOf = (call: Pick<Call, "starts_at" | "duration_min">) => Date.parse(call.starts_at) + call.duration_min * 60_000;

/** Booked and not over yet, soonest first; everything else is an earlier one, newest first. */
export function sortCalls<C extends Call>(calls: readonly C[], now: number): { next: C[]; earlier: C[] } {
  const comes = (call: C) => call.status === "booked" && endOf(call) > now;
  const at = (call: C) => Date.parse(call.starts_at);
  return { next: calls.filter(comes).sort((a, b) => at(a) - at(b)), earlier: calls.filter((c) => !comes(c)).sort((a, b) => at(b) - at(a)) };
}

export const firstNameOf = (call: Pick<Call, "full_name">): string => call.full_name.trim().split(/\s+/)[0] || call.full_name;

/** Which day a call is on for Alişan: 0 today, 1 tomorrow, more, or less when it was. */
export const daysAway = (startsAt: string, now: number, timeZone: string): number =>
  daysBetween(zonedDateTimeParts(now, timeZone).date, zonedDateTimeParts(startsAt, timeZone).date);

/** "Toronto, 9:00 AM"; only the city when it is Alişan's own zone. */
export function whereTheyAre(call: Pick<Call, "starts_at" | "visitor_timezone">, own: string, lang: Lang): string {
  const city = placeName(call.visitor_timezone, lang);
  const theirs = bookingTimeLabel(call.starts_at, call.visitor_timezone, lang);
  return theirs === bookingTimeLabel(call.starts_at, own, lang) ? city : `${city}, ${theirs}`;
}

// ---------------------------------------------------------------------------
// What is sent, in the visitor's language

const WORDS = {
  en: {
    title: "Free call with Alişan",
    details: "Our free call, online. The Google Meet link is in this invitation.",
    hello: "Hi {name},",
    bye: "Alişan",
    zone: "{when} ({city} time)",
    plain: { subject: "Our free call on {day}", body: "our free call is on {when}.\n\nGoogle Meet: \n\nSee you then," },
    moved: {
      subject: "Our free call has a new time",
      body: "I had to move our free call. It is now on {when}.\n\nIf that does not work for you, just reply and we will find another time.",
    },
    cancelled: {
      subject: "Our free call on {day}",
      body: "I am sorry, I have to cancel our free call on {when}.\n\nYou can choose a new time here:\n{link}",
    },
  },
  tr: {
    title: "Alişan ile ücretsiz görüşme",
    details: "Ücretsiz görüşmemiz, online. Google Meet bağlantısı bu davetin içinde.",
    hello: "Selam {name},",
    bye: "Alişan",
    zone: "{when} ({city} saatiyle)",
    plain: { subject: "Ücretsiz görüşmemiz: {day}", body: "ücretsiz görüşmemizin zamanı: {when}.\n\nGoogle Meet: \n\nGörüşmek üzere," },
    moved: {
      subject: "Görüşmemizin yeni saati",
      body: "ücretsiz görüşmemizi başka bir saate almam gerekti. Yeni zamanı: {when}.\n\nSana uymuyorsa bu e-postayı yanıtla, başka bir saat bulalım.",
    },
    cancelled: {
      subject: "Ücretsiz görüşmemiz: {day}",
      body: "üzgünüm, {when} için planladığımız ücretsiz görüşmeyi iptal etmem gerekiyor.\n\nBuradan yeni bir saat seçebilirsin:\n{link}",
    },
  },
} as const;

const langOf = (call: Pick<Call, "preferred_language">): Lang => (call.preferred_language === "tr" ? "tr" : "en");
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

/**
 * Google Calendar with the call filled in: Alişan only has to save it. `add`
 * (the guest) and `vcon` (a Meet link) work, but Google does not document them;
 * that is why "Write an email" and "Copy email" stay.
 */
export function invitationUrl(call: Call): string {
  const words = WORDS[langOf(call)];
  return "https://calendar.google.com/calendar/render?action=TEMPLATE"
    + `&text=${encodeURIComponent(words.title)}`
    + `&dates=${stamp(Date.parse(call.starts_at))}/${stamp(endOf(call))}`
    + `&details=${encodeURIComponent(words.details)}`
    + `&add=${encodeURIComponent(call.email)}`
    + "&vcon=meet";
}

export type MailKind = "plain" | "moved" | "cancelled";

/** A filled-in email: Alişan reads it over and sends it himself. */
export function mailUrl(call: Call, kind: MailKind): string {
  const lang = langOf(call);
  const words = WORDS[lang];
  const { visitor_timezone: zone, starts_at: at } = call;
  const when = words.zone.replace("{when}", bookingWhen(at, zone, lang, "long")).replace("{city}", placeName(zone, lang));
  const day = bookingWhen(at, zone, lang, "long").split(/, (?=\d{1,2}:)/)[0];
  const fill = (text: string) => text.replace("{when}", when).replace("{day}", day).replace("{link}", `${CLIENT_LINK_ORIGIN}/fms`);
  // Mail programs expect CRLF between the lines (RFC 6068).
  const body = [words.hello.replace("{name}", firstNameOf(call)), "", fill(words[kind].body), ...(kind === "plain" ? [] : [""]), words.bye].join("\n").replace(/\n/g, "\r\n");
  return `mailto:${encodeURIComponent(call.email).replace("%40", "@")}?subject=${encodeURIComponent(fill(words[kind].subject))}&body=${encodeURIComponent(body)}`;
}

// ---------------------------------------------------------------------------
// When he is free

/** Where most callers are. */
const CALLERS_ZONE = "America/Toronto";

export interface HoursThere {
  from: string;
  until: string;
  /** Worth a word: at night, or early in the morning. */
  hint: "night" | "early" | null;
}

/** His hours on the next open day, as they are in Toronto; null when he is there himself. */
export function hoursInToronto(settings: Pick<FmsSettings, "timezone" | "fms_days" | "fms_window_start" | "fms_window_end">, now: number, lang: Lang): HoursThere | null {
  if (settings.timezone === CALLERS_ZONE) return null;
  const today = zonedDateTimeParts(now, settings.timezone).date;
  const next = Array.from({ length: 8 }, (_, i) => addLocalDays(today, i)).find((date) => settings.fms_days.includes(new Date(`${date}T12:00:00Z`).getUTCDay() || 7)) ?? today;
  const at = (time: string) => {
    const resolved = resolveZonedDateTime({ date: next, time: time.slice(0, 5) }, settings.timezone, "earlier");
    return resolved.ok ? resolved.startsAt : null;
  };
  const [from, until] = [at(settings.fms_window_start), at(settings.fms_window_end)];
  if (!from || !until) return null;
  const hour = (instant: string) => {
    const { time } = zonedDateTimeParts(instant, CALLERS_ZONE);
    return Number(time.slice(0, 2)) + Number(time.slice(3, 5)) / 60;
  };
  const [a, b] = [hour(from), hour(until)];
  return {
    from: bookingTimeLabel(from, CALLERS_ZONE, lang),
    until: bookingTimeLabel(until, CALLERS_ZONE, lang),
    hint: a < 6 || b > 22.5 || b < a ? "night" : b <= 11 ? "early" : null,
  };
}

/** One tap on plus or minus: half an hour, or as much of it as the calls fit into. */
export const hourStep = (slotMin: number): number => Math.max(1, Math.ceil(30 / slotMin)) * slotMin;

/** "15:00" and 30 minutes → "15:30"; null outside the day. */
export function shiftTime(time: string, by: number): string | null {
  const total = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) + by;
  return total < 0 || total >= 24 * 60 ? null : `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
