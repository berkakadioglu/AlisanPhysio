/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildChat, initialsOf, pickHome } = require("../src/lib/program-home.ts");
const { monthName, weekCountText } = require("../src/lib/week.ts");

const program = (monthStart, over = {}) => ({
  id: `p-${monthStart}`,
  monthStart,
  title: "",
  notes: "Focus on form.",
  createdAt: `${monthStart}T06:12:00.000Z`,
  days: [{ title: "Upper body", picture: null }],
  ...over,
});
const OCT = program("2026-10-01");
const NOV = program("2026-11-01");
const DEC = program("2026-12-01");
const JAN = program("2027-01-01");
const ids = (list) => list.map((p) => p.monthStart.slice(0, 7));

test("home: this month, with the earlier ones newest first", () => {
  const pick = pickHome([OCT, DEC, NOV], "2026-12-01");
  assert.equal(pick.home, DEC);
  assert.equal(pick.missingMonth, null);
  assert.equal(pick.next, null);
  assert.deepEqual(ids(pick.earlier), ["2026-11", "2026-10"]);
});

test("home: this month not written yet shows the latest one and says so", () => {
  const pick = pickHome([OCT, NOV, DEC], "2027-01-01");
  assert.equal(pick.home, DEC);
  assert.equal(pick.missingMonth, "2027-01-01");
  assert.deepEqual(ids(pick.earlier), ["2026-11", "2026-10"]);
});

test("home: next month already written is offered, never shown by itself", () => {
  const pick = pickHome([JAN, DEC, program("2027-02-01")], "2026-12-01");
  assert.equal(pick.home, DEC);
  assert.equal(pick.next, JAN);
});

test("home: a client who starts next month sees that month; nothing at all is an empty chat", () => {
  const pick = pickHome([JAN], "2026-12-01");
  assert.equal(pick.home, JAN);
  assert.equal(pick.next, null);
  assert.equal(pick.missingMonth, null);
  assert.deepEqual(pickHome([], "2026-12-01"), { home: null, missingMonth: null, next: null, earlier: [] });
});

test("home: a program Alişan only just created counts as not written", () => {
  const bare = program("2027-01-01", { notes: "  ", days: [] });
  const pick = pickHome([DEC, bare], "2027-01-01");
  assert.equal(pick.home, DEC);
  assert.equal(pick.missingMonth, "2027-01-01");
  assert.equal(pickHome([DEC, bare], "2026-12-01").next, null);
});

const chat = (over = {}) => {
  const pick = over.pick ?? pickHome([OCT, NOV, DEC], "2026-12-01");
  return buildChat({
    lang: "en",
    base: "/dashboard",
    program: pick.home,
    pick,
    messages: [],
    review: null,
    readOnly: false,
    now: new Date("2026-12-19T10:00:00Z"),
    timeZone: "Europe/Istanbul",
    ...over,
  });
};
const short = (items) => items.map((i) => (i.kind === "day" ? `[${i.label}]` : i.kind === "line" ? i.text : i.kind));

test("chat: the note under the day it was written, then today", () => {
  const items = chat();
  assert.deepEqual(short(items), ["[1 December]", "note", "[Today]"]);
  assert.equal(items[1].time, "09:12");
  assert.equal(items[1].title, null);
});

test("chat: a note written today has one Today chip; a program without a note starts with Today", () => {
  const today = program("2026-12-01", { createdAt: "2026-12-19T07:00:00Z" });
  assert.deepEqual(short(chat({ pick: pickHome([today], "2026-12-01") })), ["[Today]", "note"]);
  const silent = program("2026-12-01", { notes: null });
  assert.deepEqual(short(chat({ pick: pickHome([silent], "2026-12-01") })), ["[Today]"]);
});

test("chat: a title that is more than the month stays readable", () => {
  const named = program("2026-12-01", { title: "Knee rehab", notes: null });
  const items = chat({ pick: pickHome([named], "2026-12-01") });
  assert.equal(items[1].title, "Knee rehab");
  assert.equal(chat({ pick: pickHome([program("2026-12-01", { title: "December 2026" })], "2026-12-01") })[1].title, null);
});

const message = (id, createdAt, read = true) => ({ id, title: "Hi", body: null, read, createdAt });

test("chat: Alişan's messages since the month began, older ones only while unread", () => {
  const messages = [
    message("late", "2026-12-10T08:00:00Z"),
    message("old-read", "2026-11-20T08:00:00Z"),
    message("old-unread", "2026-11-25T08:00:00Z", false),
    message("same-day", "2026-12-10T07:00:00Z"),
  ];
  const items = chat({ messages });
  assert.deepEqual(items.filter((i) => i.kind === "message").map((i) => [i.id, i.unread]), [["old-unread", true], ["same-day", false], ["late", false]]);
  assert.deepEqual(items.filter((i) => i.kind === "day").map((i) => i.label), ["1 December", "25 November", "10 December", "Today"]);
});

test("chat: an earlier month shows its own messages, no Today and no news lines", () => {
  const pick = pickHome([NOV, DEC, JAN], "2026-12-01");
  const items = chat({ pick, program: NOV, messages: [message("a", "2026-11-05T08:00:00Z"), message("b", "2026-12-05T08:00:00Z")] });
  assert.deepEqual(short(items), ["[1 November]", "note", "[5 November]", "message"]);
});

test("chat: not ready, ready too, and the review, each with its place to go", () => {
  const waiting = chat({ pick: pickHome([DEC], "2027-01-01"), now: new Date("2027-01-02T10:00:00Z") });
  assert.deepEqual(short(waiting), ["[1 December 2026]", "note", "[Today]", "Your January program isn't ready yet. Keep going with December."]);

  const items = chat({ pick: pickHome([DEC, JAN], "2026-12-01"), review: "due" });
  const lines = items.filter((i) => i.kind === "line");
  assert.deepEqual(lines.map((l) => l.text), ["January is ready too.", "December is almost over. How did it go?"]);
  assert.deepEqual(lines[0].action, { label: "Open January", href: `/dashboard/${JAN.id}` });
  assert.equal(lines[1].action.href, `/dashboard/review?program=${DEC.id}`);
});

test("chat: the staff preview never links to the client's review", () => {
  assert.deepEqual(chat({ review: "due", readOnly: true }).filter((i) => i.kind === "line"), []);
});

test("chat: without a program only the messages stand there", () => {
  const pick = pickHome([], "2026-12-01");
  assert.deepEqual(short(chat({ pick, messages: [message("a", "2026-12-05T08:00:00Z")] })), ["[5 December]", "message", "[Today]"]);
});

test("chat: days follow the client's time zone", () => {
  const late = program("2026-12-01", { createdAt: "2026-12-01T03:00:00Z" });
  const items = chat({ pick: pickHome([late], "2026-12-01"), timeZone: "America/Toronto" });
  assert.equal(items[0].label, "30 November");
  assert.equal(items[1].time, "22:00");
});

test("words: month names, week counts and initials in both languages", () => {
  assert.equal(monthName("en", "2026-12-01"), "December");
  assert.equal(monthName("tr", "2026-08-01"), "Ağustos");
  assert.deepEqual([0, 1, 2].map((n) => weekCountText("en", n)), ["Nothing yet this week", "1 workout this week", "2 workouts this week"]);
  assert.deepEqual([0, 1, 2].map((n) => weekCountText("tr", n)), ["Bu hafta henüz antrenman yok", "Bu hafta 1 antrenman", "Bu hafta 2 antrenman"]);
  assert.equal(initialsOf("ilker  Su Can", "tr"), "İS");
  assert.equal(initialsOf("deniz", "en"), "D");
  assert.equal(initialsOf(" ", "en"), "A");
});
