/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The free call, on both sides: the visitor's three questions (where, when,
// who), and Alişan's page (the next call, the invitation, moving, cancelling,
// when he is free).
require("./load-ts.cjs");
// CSS modules: every class is its own name.
require.extensions[".css"] = (module) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, name) => String(name) }) };
};
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const React = require("react");
const { renderToString } = require("react-dom/server");
const B = require("../src/lib/booking-places.ts");
const C = require("../src/lib/calls.ts");
const F = require("../src/lib/fms.ts");
const { fmsCopy } = require("../src/lib/fms-copy.ts");
const { notificationText, notificationLink } = require("../src/lib/notification-text.ts");

const SRC = path.join(__dirname, "../src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8").replace(/\r\n/g, "\n");
const [IST, TOR] = ["Europe/Istanbul", "America/Toronto"];
const plain = (text) => text.replace(/\u00a0/g, " ");
const slot = (startsAt) => ({ startsAt, durationMin: 30 });
const SETTINGS = { timezone: IST, fms_enabled: true, fms_days: [1, 2, 3, 4, 5], fms_window_start: "15:00:00", fms_window_end: "18:00:00", fms_slot_min: 30, fms_min_notice_hours: 12, fms_horizon_days: 14 };
const ID = "4f1c2b3a-1111-4222-8333-444455556666";
const call = (over = {}) => ({
  id: ID, created_at: "2026-12-20T10:00:00Z", full_name: "Ece Yılmaz", email: "ece.yilmaz@example.com", starts_at: "2026-12-25T14:00:00.000Z",
  duration_min: 30, visitor_timezone: TOR, preferred_language: "en", status: "booked", admin_note: null, invited_at: null, ...over,
});

// ---------------------------------------------------------------------------
// The visitor

test("where: Istanbul and Toronto first, then the device's own zone, nine cities; a city keeps its name", () => {
  assert.deepEqual(B.firstPlaces("tr"), [{ zone: IST, name: "İstanbul" }, { zone: TOR, name: "Toronto" }]);
  assert.equal(B.otherPlaces("en").length, 9);
  assert.deepEqual(B.otherPlaces("tr").map((p) => p.name).filter((n, i) => n !== B.otherPlaces("en")[i].name), ["Montreal", "Londra", "Sidney"]);
  assert.ok([...B.firstPlaces("en"), ...B.otherPlaces("en")].every((p) => Intl.supportedValuesOf("timeZone").includes(p.zone)));
  assert.equal(B.devicePlace(IST, "en"), null, "one of the two large buttons already");
  assert.equal(B.devicePlace(null, "en"), null);
  assert.deepEqual(B.devicePlace("America/Halifax", "en"), { zone: "America/Halifax", name: "Halifax" });
  assert.equal(B.placeName("America/Argentina/Buenos_Aires", "tr"), "Buenos Aires");
  assert.equal(B.placeName("America/Edmonton", "en"), "Calgary");
});

test("when: only days with a free time, in the visitor's own zone, by the part of the day", () => {
  // 3 to 6 PM in Istanbul; the last one is the next day in Sydney.
  const slots = ["2026-12-25T12:00:00Z", "2026-12-25T14:30:00Z", "2026-12-28T12:00:00Z"].map(slot);
  const [first, second] = F.bookingDays(slots, TOR, "en");
  assert.deepEqual([first.weekday, first.day, first.month, first.date], ["Fri", "25", "Dec", "2026-12-25"]);
  assert.deepEqual(first.parts.map((p) => [p.part, p.slots.length]), [["morning", 2]]);
  assert.equal(second.date, "2026-12-28", "no Saturday, no Sunday");
  assert.deepEqual(F.bookingDays(slots, IST, "tr")[0].parts.map((p) => p.part), ["afternoon", "evening"], "17:30 is evening");
  assert.deepEqual(F.bookingDays(slots, "Australia/Sydney", "en").map((d) => d.date), ["2026-12-25", "2026-12-26", "2026-12-28"]);
  assert.deepEqual(F.bookingDays([], TOR, "en"), []);
});

test("when the clocks change: his 3 PM stays 3 PM, and the visitor sees their own hour move", () => {
  // Canada goes over to summer time on 14 March 2027, Türkiye never does.
  const settings = { ...SETTINGS, fms_days: [5, 1], fms_min_notice_hours: 0, fms_horizon_days: 7 };
  const slots = F.generateFmsSlots(settings, [], new Date("2027-03-11T09:00:00Z"));
  const firstOf = (zone) => F.bookingDays(slots, zone, "en").map((d) => [d.date, plain(F.bookingTimeLabel(d.parts[0].slots[0].startsAt, zone, "en"))]);
  assert.deepEqual(firstOf(IST), [["2027-03-12", "3:00 PM"], ["2027-03-15", "3:00 PM"]]);
  assert.deepEqual(firstOf(TOR), [["2027-03-12", "7:00 AM"], ["2027-03-15", "8:00 AM"]]);
  // And what Alişan reads about his hours follows.
  const there = (day) => plain(C.hoursInToronto(settings, Date.parse(`${day}T09:00:00Z`), "en").from);
  assert.deepEqual([there("2027-03-12"), there("2027-03-15")], ["7:00 AM", "8:00 AM"]);
  // The invitation is in UTC: the same moment for both.
  assert.match(C.invitationUrl(call({ starts_at: "2027-03-15T12:00:00Z" })), /dates=20270315T120000Z\/20270315T123000Z/);
});

/** The booking as the server sends it, or at any step a test asks for. */
function booking(props = {}) {
  const original = Module._load;
  Module._load = function (request, parent, main) {
    if (request === "@/app/(marketing)/fms/actions") return { bookFms: async () => ({}), getFmsSlots: async () => ({}) };
    if (request === "next/link") return { __esModule: true, default: ({ prefetch, ...rest }) => (void prefetch, React.createElement("a", rest)) };
    return original.call(this, request, parent, main);
  };
  const file = require.resolve("../src/components/free-call-booking.tsx");
  delete require.cache[file];
  try {
    const { default: FreeCallBooking } = require(file);
    return renderToString(React.createElement(FreeCallBooking, { lang: "en", ...props })).replace(/<!-- -->/g, "");
  } finally {
    Module._load = original;
  }
}

test("the first question is there without waiting for anything, in both places and languages", () => {
  const home = booking();
  assert.match(home, /<h3[^>]*>Book your free call<\/h3>[\s\S]*30 minutes with Alişan, online[\s\S]*<h4[^>]*tabindex="-1"[^>]*>Where are you\?<\/h4>/i);
  assert.match(home, /<b>Istanbul<\/b>[\s\S]*<b>Toronto<\/b>[\s\S]*Somewhere else/);
  assert.match(booking({ variant: "page" }), /<h1[^>]*>Book your free call<\/h1>[\s\S]*<h2[^>]*>Where are you\?<\/h2>/);
  assert.match(booking({ lang: "tr" }), /Nereden bağlanıyorsun\?[\s\S]*<b>İstanbul<\/b>/);
});

test("who: the consent, the honeypot and what was typed stay; a taken time leads back to the days with the reason", () => {
  const src = read("components/free-call-booking.tsx");
  assert.match(src, /type="checkbox" required checked=\{consent\}/);
  assert.match(src, /aria-hidden="true">\s*<label>\s*\{c\.website\}/);
  assert.match(src, /else if \(result\.taken\) \{[\s\S]*?setSelected\(null\);\s*move\("when"\);\s*setError\(result\.error\);\s*await load\(\);/);
  // Nothing on the way back empties a field.
  assert.doesNotMatch(src, /set(Name|Email|Consent)\((""|false)\)/);
  assert.match(src, /questionRef\.current\?\.focus\(\{ preventScroll: true \}\)/, "the new question gets the focus");
  for (const word of ["googleCalendar", "otherCalendar", "prepAgain", "whatNext", "<PrepSheet"]) assert.ok(src.includes(word), `${word} is still in the confirmation`);
});

// ---------------------------------------------------------------------------
// Alişan

const NOW = Date.parse("2026-12-24T18:30:00Z");

test("the next call is the soonest one that is not over; the others are earlier ones, newest first", () => {
  const list = [
    call({ id: "later", starts_at: "2026-12-28T12:30:00Z" }),
    call({ id: "running", starts_at: "2026-12-24T18:10:00Z" }),
    call({ id: "asks", starts_at: "2026-12-22T13:00:00Z" }),
    call({ id: "over", starts_at: "2026-12-24T18:00:00Z" }),
    call({ id: "cancelled", starts_at: "2026-12-30T12:30:00Z", status: "cancelled" }),
  ];
  const { next, earlier } = C.sortCalls(list, NOW);
  assert.deepEqual(next.map((c) => c.id), ["running", "later"], "one that is going on is still the next one");
  assert.deepEqual(earlier.map((c) => c.id), ["cancelled", "over", "asks"]);
  // Tomorrow is Alişan's tomorrow.
  assert.equal(C.daysAway("2026-12-25T14:00:00Z", NOW, IST), 1);
  assert.equal(C.daysAway("2026-12-24T21:30:00Z", NOW, IST), 1, "half past midnight in Istanbul");
  assert.equal(C.daysAway("2026-12-24T21:30:00Z", NOW, TOR), 0);
  assert.equal(plain(C.whereTheyAre(call(), IST, "en")), "Toronto, 9:00 AM");
  assert.equal(C.whereTheyAre(call({ visitor_timezone: IST }), IST, "tr"), "İstanbul");
  assert.equal(C.whereTheyAre(call({ visitor_timezone: "Europe/London" }), IST, "tr"), "Londra, 14:00");
});

test("the invitation: title, UTC times, the guest and a Meet link, in the visitor's language", () => {
  const url = new URL(C.invitationUrl(call()));
  assert.equal(url.origin + url.pathname, "https://calendar.google.com/calendar/render");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    action: "TEMPLATE", text: "Free call with Alişan", dates: "20261225T140000Z/20261225T143000Z",
    details: "Our free call, online. The Google Meet link is in this invitation.", add: "ece.yilmaz@example.com", vcon: "meet",
  });
  assert.equal(new URL(C.invitationUrl(call({ preferred_language: "tr" }))).searchParams.get("text"), "Alişan ile ücretsiz görüşme");
  assert.equal(new URL(C.invitationUrl(call({ email: "a+b&vcon=x@example.com" }))).searchParams.get("add"), "a+b&vcon=x@example.com", "an address can add nothing of its own");
});

test("the emails: filled in for the visitor, in their language and their time", () => {
  const mail = (kind, over) => {
    const url = C.mailUrl(call(over), kind);
    const query = new URLSearchParams(url.slice(url.indexOf("?")).replace(/\+/g, "%2B"));
    return { to: url.slice(0, url.indexOf("?")), subject: query.get("subject"), body: plain(query.get("body")) };
  };
  const plainMail = mail("plain");
  assert.equal(plainMail.to, "mailto:ece.yilmaz@example.com");
  assert.equal(plainMail.subject, "Our free call on Friday, December 25");
  assert.match(plainMail.body, /^Hi Ece,\r\n\r\nour free call is on Friday, December 25, 9:00 AM \(Toronto time\)\./);
  assert.match(mail("moved").body, /I had to move our free call\. It is now on Friday, December 25, 9:00 AM \(Toronto time\)\./);
  assert.match(mail("cancelled").body, /I have to cancel[\s\S]*https:\/\/trainwithalisan\.com\/fms\r\n\r\nAlişan$/);
  const tr = mail("moved", { preferred_language: "tr", visitor_timezone: IST });
  assert.match(tr.body, /^Selam Ece,\r\n\r\nücretsiz görüşmemizi başka bir saate almam gerekti\. Yeni zamanı: 25 Aralık Cuma, 17:00 \(İstanbul saatiyle\)\./);
  for (const kind of ["plain", "moved", "cancelled"]) assert.doesNotMatch(Object.values(mail(kind, { preferred_language: "tr" })).join("\n"), /randevu|\{|—/i);
  assert.doesNotMatch(C.mailUrl(call({ email: "x@example.com?bcc=all@example.com" }), "plain"), /\?bcc=/, "an address can't add a receiver");
});

test("when he is free, as it is in Toronto", () => {
  const there = (over, now = NOW) => {
    const hours = C.hoursInToronto({ ...SETTINGS, ...over }, now, "en");
    return hours && [plain(hours.from), plain(hours.until), hours.hint];
  };
  assert.deepEqual(there({}), ["7:00 AM", "10:00 AM", "early"]);
  assert.deepEqual(there({ fms_window_end: "20:30" }), ["7:00 AM", "12:30 PM", null]);
  assert.deepEqual(there({ fms_window_start: "10:00", fms_window_end: "12:00" }), ["2:00 AM", "4:00 AM", "night"]);
  assert.deepEqual(there({}, Date.parse("2026-07-10T09:00:00Z")), ["8:00 AM", "11:00 AM", "early"], "summer time over there");
  assert.equal(there({ timezone: TOR }), null, "he is there himself");
});

test("the hours move by half an hour that fits, and what can't be saved says why", () => {
  assert.deepEqual([5, 15, 30, 45, 60].map(C.hourStep), [30, 30, 30, 45, 60]);
  assert.equal(C.shiftTime("15:00", 30), "15:30");
  assert.equal(C.shiftTime("00:00", -30), null);
  assert.equal(C.shiftTime("23:30", 30), null);
  const why = (over) => F.fmsSettingsProblem({ ...SETTINGS, ...over });
  assert.equal(why({}), null);
  assert.equal(why({ fms_days: [] }), "days");
  assert.equal(why({ fms_window_end: "15:00" }), "order");
  assert.equal(why({ fms_slot_min: 50 }), "fit");
  assert.equal(why({ fms_slot_min: 7 }), "length");
  assert.equal(why({ fms_min_notice_hours: NaN }), "notice");
  assert.equal(why({ fms_horizon_days: 91 }), "ahead");
  assert.equal(why({ timezone: "Mars/Base" }), "timezone");
  for (const lang of ["en", "tr"]) for (const key of ["timezone", "days", "length", "order", "fit", "notice", "ahead", "error"]) assert.ok(fmsCopy(lang).calls.problem[key], `${lang} ${key}`);
});

// ---- The actions --------------------------------------------------------------

/** The page's actions on a pretend database: `rows` are its bookings, `errors` what it answers per update. */
function actions({ rows = [call()], errors = [], slots = [slot("2026-12-28T12:00:00.000Z")], staff = true } = {}) {
  const updates = [];
  const from = () => {
    const query = { filters: {} };
    return Object.assign(query, {
      update(fields) { query.fields = fields; return query; },
      eq(key, value) { query.filters[key] = value; return query; },
      select: () => query,
      async maybeSingle() {
        updates.push({ fields: query.fields, filters: query.filters });
        const error = errors.shift();
        if (error) return { data: null, error };
        const row = rows.find((r) => Object.entries(query.filters).every(([k, v]) => r[k] === v || k === "singleton"));
        if (row) Object.assign(row, query.fields);
        return { data: row ? { id: row.id } : null, error: null };
      },
    });
  };
  const original = Module._load;
  Module._load = function (request, parent, main) {
    if (request === "@/lib/admin-auth") return { requireStaff: async () => { if (!staff) throw new Error("NEXT_REDIRECT"); return { supabase: { from } }; } };
    if (request === "next/cache") return { revalidatePath() {} };
    if (request === "@/lib/fms-data") return { loadCoachSlots: async () => slots };
    return original.call(this, request, parent, main);
  };
  const file = require.resolve("../src/app/admin/fms/actions.ts");
  delete require.cache[file];
  try {
    return { ...require(file), updates, rows };
  } finally {
    Module._load = original;
  }
}

test("the invitation is written down; before migration 0028 the button works and remembers nothing", async () => {
  const now = actions();
  assert.deepEqual(await now.markInvited(ID, true), { ok: true });
  assert.ok(Date.parse(now.rows[0].invited_at) > 0);
  await now.markInvited(ID, false);
  assert.equal(now.rows[0].invited_at, null, "not sent after all");
  const before = actions({ errors: [{ code: "PGRST204" }] });
  assert.deepEqual(await before.markInvited(ID, true), { ok: true });
  assert.equal(before.updates.length, 1);
});

test("moving: only to one of his free times, and the invitation has to go out again", async () => {
  const to = "2026-12-28T12:00:00.000Z";
  const moved = actions({ rows: [call({ invited_at: "2026-12-21T10:00:00Z" })] });
  assert.deepEqual(await moved.moveCall(ID, to), { ok: true });
  assert.deepEqual([moved.rows[0].starts_at, moved.rows[0].invited_at], [to, null]);
  assert.deepEqual(await actions().moveCall(ID, "2026-12-28T03:00:00.000Z"), { ok: false, reason: "taken" }, "not his time");
  assert.deepEqual(await actions({ errors: [{ code: "23505" }] }).moveCall(ID, to), { ok: false, reason: "taken" }, "the database says no");
  assert.deepEqual(await actions({ rows: [call({ status: "cancelled" })] }).moveCall(ID, to), { ok: false, reason: "error" }, "a cancelled one does not move");
  // Before 0028: without the invitation, the move itself still counts.
  const before = actions({ errors: [{ code: "PGRST204" }] });
  assert.deepEqual(await before.moveCall(ID, to), { ok: true });
  assert.deepEqual(Object.keys(before.updates[1].fields), ["starts_at", "duration_min"]);
});

test("cancelling, how it went, the note: one thing at a time, only for staff, nothing else gets in", async () => {
  const a = actions();
  assert.deepEqual(await a.cancelCall(ID), { ok: true });
  assert.deepEqual(a.updates[0], { fields: { status: "cancelled" }, filters: { id: ID, status: "booked" } });
  assert.deepEqual(await a.answerCall(ID, "no_show"), { ok: true });
  assert.deepEqual(await a.answerCall(ID, "cancelled"), { ok: false, reason: "error" }, "cancelling asks first, elsewhere");
  assert.deepEqual(await a.answerCall("1 or 1=1", "booked"), { ok: false, reason: "error" });
  assert.deepEqual(await a.saveCallNote(ID, "  Knee  "), { ok: true });
  assert.equal(a.rows[0].admin_note, "Knee");
  assert.deepEqual(await a.saveCallNote(ID, "x".repeat(4001)), { ok: false, reason: "error" });
  const nobody = actions({ staff: false });
  for (const run of [() => nobody.cancelCall(ID), () => nobody.moveCall(ID, "x"), () => nobody.freeTimes(ID), () => nobody.updateFmsSettings(SETTINGS)]) await assert.rejects(run, /NEXT_REDIRECT/);
  assert.deepEqual(nobody.updates, []);
});

test("his hours: saved, or the reason why not; only the call's own settings are written", async () => {
  const a = actions();
  assert.equal(await a.updateFmsSettings({ ...SETTINGS, fms_days: [] }), "days");
  assert.equal(a.updates.length, 0);
  assert.equal(await a.updateFmsSettings({ ...SETTINGS, coach_id: "x" }), null);
  assert.deepEqual(Object.keys(a.updates[0].fields).sort(), Object.keys(SETTINGS).sort());
  assert.equal(await actions({ errors: [{ code: "57014" }] }).updateFmsSettings(SETTINGS), "error");
});

test("the bell writes the sentence itself, and leads to the call", () => {
  const n = { type: "free_call", title: "Ece Yılmaz", body: null, link: null, params: { booking_id: ID, name: "Ece Yılmaz", starts_at: "2026-12-25T14:00:00Z" } };
  assert.equal(notificationText("en", n).title, "Ece Yılmaz booked a free call");
  assert.equal(notificationText("tr", n).title, "Ece Yılmaz ücretsiz görüşme aldı");
  assert.match(plain(notificationText("en", n).body), /^\w+, December 2[45], \d+:00 [AP]M$/);
  assert.equal(notificationText("en", { ...n, params: {} }).body, null);
  assert.equal(notificationLink(n), `/admin/fms#booking-${ID}`);
  assert.equal(notificationLink({ ...n, params: { booking_id: "javascript:alert(1)" } }), "/admin/fms");
});

test("the page: nothing says randevu any more, and the old form is gone", () => {
  assert.equal(fs.existsSync(path.join(SRC, "app/admin/fms/fms-manager.tsx")), false);
  assert.doesNotMatch(JSON.stringify(fmsCopy("tr")), /randevu/i);
  const page = read("app/admin/fms/page.tsx");
  assert.match(page, /\.from\("fms_bookings"\)\.select\("\*"\)/, "without 0028 there is no invited_at to name");
  assert.match(page, /await Promise\.all\(\[requireStaff\(\), getLang\(\)\]\)/);
});
