/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The free-call booking widget and the post-booking prep flow: 12-hour /
// 24-hour times, the Google Calendar link, the twa-prep sessionStorage
// contract, the assessment prefill, and the admin email matching.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  bookingTimeLabel,
  bookingDateLabel,
  bookingWhen,
  googleCalendarUrl,
} = require("../src/lib/fms.ts");
const {
  PREP_STORAGE_KEY,
  PREP_WINDOW_BEFORE_MS,
  isPrepParam,
  parsePrepDetails,
  serializePrepDetails,
  prefillFromPrep,
  findPrepRequest,
  findPrepBooking,
} = require("../src/lib/prep.ts");
const { fmsCopy } = require("../src/lib/fms-copy.ts");
const { MARKETING } = require("../src/lib/marketing-content.ts");

const NBSP = " ";
// 18:30 UTC = 1:30 PM in Toronto (EST, UTC−5) = 21:30 in Istanbul (UTC+3).
const AT = "2026-12-01T18:30:00.000Z";

// ---------------------------------------------------------------------------
// Times

test("EN booking times are 12-hour, TR booking times are 24-hour", () => {
  assert.equal(bookingTimeLabel(AT, "America/Toronto", "en"), `1:30${NBSP}PM`);
  assert.equal(bookingTimeLabel("2026-12-01T16:00:00Z", "America/Toronto", "en"), `11:00${NBSP}AM`);
  assert.equal(bookingTimeLabel("2026-12-01T17:00:00Z", "America/Toronto", "en"), `12:00${NBSP}PM`);
  assert.equal(bookingTimeLabel("2026-12-02T05:00:00Z", "America/Toronto", "en"), `12:00${NBSP}AM`);
  assert.equal(bookingTimeLabel(AT, "Europe/Istanbul", "tr"), "21:30");
  assert.equal(bookingTimeLabel("2026-12-01T06:05:00Z", "Europe/Istanbul", "tr"), "09:05");
  // The same instant in the visitor's zone, not the coach's.
  assert.equal(bookingTimeLabel(AT, "Europe/Istanbul", "en"), `9:30${NBSP}PM`);
  assert.equal(bookingTimeLabel(AT, "America/Toronto", "tr"), "13:30");
});

test("the time never wraps between the digits and AM/PM, whatever space the engine uses", () => {
  for (const zone of ["America/Toronto", "America/Vancouver", "UTC"]) {
    assert.doesNotMatch(bookingTimeLabel(AT, zone, "en"), /[  ]/);
  }
});

test("the selected-time summary has no year and no coach time", () => {
  assert.equal(bookingDateLabel(AT, "America/Toronto", "en"), "Tue, Dec 1");
  assert.equal(bookingDateLabel(AT, "Europe/Istanbul", "tr"), "1 Ara Sal");
  assert.equal(bookingWhen(AT, "America/Toronto", "en"), `Tue, Dec 1 · 1:30${NBSP}PM`);
  assert.equal(bookingWhen(AT, "Europe/Istanbul", "tr"), "1 Ara Sal · 21:30");
  assert.doesNotMatch(bookingWhen(AT, "America/Toronto", "en"), /2026/);
  // The long form reads as a sentence ("…before your call on <date, time>").
  assert.equal(bookingWhen(AT, "America/Toronto", "en", "long"), `Tuesday, December 1, 1:30${NBSP}PM`);
  assert.equal(bookingWhen(AT, "Europe/Istanbul", "tr", "long"), "1 Aralık Salı, 21:30");
  // A late-evening slot is on the visitor's local date.
  assert.equal(bookingDateLabel("2026-12-02T03:30:00Z", "America/Toronto", "en"), "Tue, Dec 1");
});

test("booking copy: no year line, no 'Alişan's time', no 'No automated email' sentence", () => {
  for (const lang of ["en", "tr"]) {
    const c = fmsCopy(lang).book;
    assert.equal("alisanTime" in c, false, `${lang}: the coach-time line is gone`);
    assert.doesNotMatch(c.whatNext, /automated|Otomatik/i);
    assert.ok(c.googleCalendar && c.otherCalendar, `${lang}: both calendar actions`);
  }
  assert.equal(fmsCopy("en").book.googleCalendar, "Add to Google Calendar");
  assert.equal(fmsCopy("en").book.otherCalendar, "Other calendar (.ics)");
});

test("TR public booking copy says 'görüşme', never 'randevu'", () => {
  const strings = JSON.stringify(fmsCopy("tr").book) + JSON.stringify(MARKETING.assessment.prep);
  assert.doesNotMatch(strings, /randevu/i);
});

// ---------------------------------------------------------------------------
// Google Calendar link

test("the Google Calendar link carries UTC start/end, title and details", () => {
  const booking = { id: "b1", starts_at: AT, duration_min: 30, visitor_timezone: "America/Toronto" };
  const href = googleCalendarUrl(booking, "en");
  const url = new URL(href);
  assert.equal(url.origin + url.pathname, "https://calendar.google.com/calendar/render");
  assert.equal(url.searchParams.get("action"), "TEMPLATE");
  assert.equal(url.searchParams.get("dates"), "20261201T183000Z/20261201T190000Z");
  // The slash between start and end stays literal (Google's documented form).
  assert.match(href, /dates=20261201T183000Z\/20261201T190000Z/);
  assert.equal(url.searchParams.get("text"), "Free call with Alişan");
  assert.match(url.searchParams.get("details"), /Google Meet/);
  // Encoded with %20, never a raw space or "+".
  assert.doesNotMatch(href, / /);
  assert.match(href, /text=Free%20call%20with%20Ali%C5%9Fan/);
});

test("the Google Calendar link works across midnight UTC and in Turkish", () => {
  const booking = { id: "b2", starts_at: "2026-12-31T23:45:00Z", duration_min: 30, visitor_timezone: "Europe/Istanbul" };
  const url = new URL(googleCalendarUrl(booking, "tr"));
  assert.equal(url.searchParams.get("dates"), "20261231T234500Z/20270101T001500Z");
  assert.equal(url.searchParams.get("text"), "Alişan ile ücretsiz görüşme");
  assert.match(url.searchParams.get("details"), /Google Meet/);
});

// ---------------------------------------------------------------------------
// The twa-prep sessionStorage contract

const NOW = new Date("2026-11-28T12:00:00Z");
const VALID = { name: "Deniz Aydın", email: "Deniz@Example.com", startsAt: AT, timezone: "America/Toronto" };

test("prep details round-trip through sessionStorage under 'twa-prep'", () => {
  assert.equal(PREP_STORAGE_KEY, "twa-prep");
  const raw = serializePrepDetails(VALID);
  assert.deepEqual(JSON.parse(raw), VALID);
  assert.deepEqual(parsePrepDetails(raw, NOW), { ...VALID, email: "Deniz@Example.com" });
});

test("prep details that are missing, malformed or stale are ignored", () => {
  for (const bad of [
    null,
    undefined,
    "",
    "not json",
    "[]",
    "42",
    JSON.stringify({ ...VALID, name: "" }),
    JSON.stringify({ ...VALID, name: "   " }),
    JSON.stringify({ ...VALID, name: "x".repeat(121) }),
    JSON.stringify({ ...VALID, email: "nope" }),
    JSON.stringify({ ...VALID, email: 42 }),
    JSON.stringify({ ...VALID, startsAt: "tomorrow" }),
    JSON.stringify({ ...VALID, timezone: "Mars/Olympus" }),
    JSON.stringify({ ...VALID, timezone: undefined }),
    // The call has already started: nothing left to prepare.
    JSON.stringify({ ...VALID, startsAt: "2026-11-28T11:59:00Z" }),
  ]) {
    assert.equal(parsePrepDetails(bad, NOW), null, String(bad));
  }
});

test("extra keys are dropped and values trimmed", () => {
  const parsed = parsePrepDetails(JSON.stringify({ ...VALID, name: "  Deniz  ", email: " d@x.co ", phone: "123" }), NOW);
  assert.deepEqual(parsed, { name: "Deniz", email: "d@x.co", startsAt: AT, timezone: "America/Toronto" });
});

test("?prep=1 is the only switch", () => {
  assert.equal(isPrepParam("1"), true);
  assert.equal(isPrepParam(["1"]), true);
  for (const v of [undefined, "", "0", "true", "yes", ["0"]]) assert.equal(isPrepParam(v), false, String(v));
});

test("the assessment prefill fills name and email, and leaves everything else as it is", () => {
  const base = { full_name: "", email: "", phone: "", country: "", selected_plan: "monthly" };
  const prep = parsePrepDetails(serializePrepDetails(VALID), NOW);
  assert.deepEqual(prefillFromPrep(base, prep), { ...base, full_name: "Deniz Aydın", email: "Deniz@Example.com" });
  // No prep: the same object, so the form behaves exactly as today.
  assert.equal(prefillFromPrep(base, null), base);
});

test("prep-mode copy: confirm step title and success sentence in both languages", () => {
  const p = MARKETING.assessment.prep;
  assert.deepEqual(p.contactTitle, { en: "Confirm your details", tr: "Bilgilerini kontrol et" });
  assert.equal(p.successTitle.en, "Thanks. Alişan will read this before your call on {when}.");
  assert.equal(p.successTitle.tr, "Teşekkürler. Alişan bunu {when} görüşmenden önce okuyacak.");
  const sheet = fmsCopy("en").book.prep;
  assert.equal(sheet.title, "Help Alişan prepare?");
  assert.equal(sheet.answer, "Answer now · 2 min");
  assert.equal(sheet.later, "Maybe later");
  assert.equal(
    sheet.body,
    "A few questions about your goal, training and any pain. About 2 minutes, and your call gets straight to the point.",
  );
  const tr = fmsCopy("tr").book.prep;
  assert.equal(tr.title, "Alişan'ın hazırlanmasına yardım eder misin?");
  assert.equal(
    tr.body,
    "Hedefin, antrenmanın ve varsa ağrınla ilgili birkaç soru. Yaklaşık 2 dakika sürer, görüşmen doğrudan konuya girer.",
  );
  assert.equal(tr.answer, "Şimdi cevapla · 2 dk");
  assert.equal(tr.later, "Sonra");
});

// ---------------------------------------------------------------------------
// Admin: matching a booking with its prep answers by email

const DAY = 24 * 60 * 60 * 1000;
const booking = {
  id: "bk",
  email: "deniz@example.com",
  created_at: "2026-11-20T10:00:00Z",
  starts_at: "2026-11-25T18:30:00Z",
};

test("the prep window opens 1 day before the booking was made and closes when the call starts", () => {
  assert.equal(PREP_WINDOW_BEFORE_MS, DAY);
  const at = (iso, id = iso) => ({ id, email: "deniz@example.com", created_at: iso });
  // Inside: right after booking, the day before booking, up to the start.
  assert.equal(findPrepRequest(booking, [at("2026-11-20T10:05:00Z", "a")])?.id, "a");
  assert.equal(findPrepRequest(booking, [at("2026-11-19T10:00:00Z", "b")])?.id, "b");
  assert.equal(findPrepRequest(booking, [at("2026-11-25T18:30:00Z", "c")])?.id, "c");
  // Outside: earlier than a day before booking, or after the call started.
  assert.equal(findPrepRequest(booking, [at("2026-11-19T09:59:59Z")]), null);
  assert.equal(findPrepRequest(booking, [at("2026-11-25T18:30:01Z")]), null);
});

test("emails match case-insensitively and trimmed; other emails never match", () => {
  const requests = [
    { id: "other", email: "someone@example.com", created_at: "2026-11-21T09:00:00Z" },
    { id: "mine", email: "  DENIZ@Example.COM ", created_at: "2026-11-21T08:00:00Z" },
  ];
  assert.equal(findPrepRequest(booking, requests)?.id, "mine");
  assert.equal(findPrepRequest({ ...booking, email: " Deniz@EXAMPLE.com" }, requests)?.id, "mine");
  assert.equal(findPrepRequest({ ...booking, email: "nobody@example.com" }, requests), null);
});

test("the most recent matching request wins", () => {
  const requests = [
    { id: "first", email: booking.email, created_at: "2026-11-20T10:05:00Z" },
    { id: "latest", email: booking.email, created_at: "2026-11-22T10:05:00Z" },
    { id: "middle", email: booking.email, created_at: "2026-11-21T10:05:00Z" },
  ];
  assert.equal(findPrepRequest(booking, requests)?.id, "latest");
});

test("a request links back to the booking whose window holds it (the soonest call)", () => {
  const request = { id: "rq", email: "Deniz@example.com", created_at: "2026-11-21T08:00:00Z" };
  const bookings = [
    booking,
    { id: "later", email: booking.email, created_at: "2026-11-21T07:00:00Z", starts_at: "2026-12-10T18:30:00Z" },
    { id: "past", email: booking.email, created_at: "2026-11-01T07:00:00Z", starts_at: "2026-11-02T18:30:00Z" },
    { id: "stranger", email: "x@example.com", created_at: "2026-11-21T07:00:00Z", starts_at: "2026-11-22T18:30:00Z" },
  ];
  assert.equal(findPrepBooking(request, bookings)?.id, "bk");
  assert.equal(findPrepBooking({ ...request, email: "none@example.com" }, bookings), null);
  assert.equal(findPrepBooking({ ...request, created_at: "2026-12-11T00:00:00Z" }, bookings), null);
});
