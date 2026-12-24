/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
/** Progress: showing up in words, and body measurements. */
const test = require("node:test");
const assert = require("node:assert/strict");
require("./load-ts.cjs");
const P = require("../src/lib/progress.ts");
const M = require("../src/lib/measurements.ts");
const { programInUse } = require("../src/lib/month-programs.ts");

const TODAY = "2026-12-24"; // a Thursday
const at = (day, hour = 10) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`).getTime();
const workout = (day, over = {}) => ({
  id: `w-${day}`,
  program: "dec",
  dayNumber: 1,
  dayTitle: "Upper body",
  day,
  seconds: 46 * 60,
  done: 16,
  finishedAt: at(day),
  exercises: null,
  ...over,
});

test("the week is told in words, with exercises and time", () => {
  const story = P.weekStory("en", [workout("2026-12-24", { seconds: 52 * 60 }), workout("2026-12-21")], TODAY);
  assert.equal(story.title, "You trained twice this week.");
  assert.equal(story.line, "32 exercises, 1 h 38 min.");
  assert.equal(story.quiet, false);
  assert.deepEqual(story.dots.map((d) => d.trained), [true, false, false, true, false, false, false]);
  assert.equal(story.dots[3].today, true);
  const tr = P.weekStory("tr", [workout("2026-12-24")], TODAY);
  assert.equal(tr.title, "Bu hafta bir kez antrenman yaptın.");
});

test("more than last week is said, less than last week never is", () => {
  const last = workout("2026-12-15");
  const line = (...days) => P.weekStory("en", [...days.map((d) => workout(d)), last], TODAY).line;
  assert.match(line("2026-12-21", "2026-12-22"), / One more than last week\.$/);
  assert.match(line("2026-12-21", "2026-12-22", "2026-12-23"), / 2 more than last week\.$/);
  assert.equal(line("2026-12-21"), "16 exercises, 46 min.");
  const less = P.weekStory("en", [workout("2026-12-21"), last, workout("2026-12-16"), workout("2026-12-17")], TODAY);
  assert.equal(less.line, "16 exercises, 46 min.");
  // The first week of all has nothing to be compared with.
  assert.equal(P.weekStory("en", [workout("2026-12-21"), workout("2026-12-22")], TODAY).line, "32 exercises, 1 h 32 min.");
});

test("a quiet week names the last workout and blames nobody", () => {
  const story = P.weekStory("en", [workout("2026-12-15"), workout("2026-12-04", { dayTitle: "Lower body" })], TODAY);
  assert.equal(story.quiet, true);
  assert.equal(story.title, "No workouts ticked this week yet.");
  assert.equal(story.line, "Your last one was Upper body, 9 days ago.");
  // Monday morning after a Sunday workout.
  assert.equal(P.weekStory("en", [workout("2026-12-20")], "2026-12-21").line, "Your last one was Upper body, yesterday.");
  assert.equal(P.weekStory("tr", [workout("2026-12-15")], TODAY).line, "Son antrenmanın 9 gün önceydi: Upper body.");
});

test("before the first workout there is no story", () => {
  assert.equal(P.weekStory("en", [], TODAY), null);
  assert.equal(P.weekStory("en", [workout("2026-12-25")], TODAY), null);
});

test("counts in words up to ten in both languages", () => {
  assert.deepEqual([1, 2, 3, 10, 11].map((n) => P.timesText("en", n)), ["once", "twice", "three times", "ten times", "11 times"]);
  assert.deepEqual([1, 2, 10, 11].map((n) => P.timesText("tr", n)), ["bir kez", "iki kez", "on kez", "11 kez"]);
});

test("the phone's own workouts count once", () => {
  const entry = (id, day) => ({
    id,
    dayNumber: 2,
    dayTitle: "Lower body",
    startedAt: at(day) - 60_000,
    finishedAt: at(day),
    seconds: null,
    done: 5,
    total: 6,
    exercises: null,
  });
  const all = P.withPhone(
    [workout("2026-12-21")],
    [
      { program: "dec", entry: entry("w-2026-12-21", "2026-12-21") },
      { program: "dec", entry: entry("new", "2026-12-24") },
      { program: "nov", entry: entry(null, "2026-11-20") },
    ],
  );
  assert.deepEqual(all.map((w) => [w.day, w.program, w.seconds]), [
    ["2026-12-24", "dec", 0],
    ["2026-12-21", "dec", 46 * 60],
    ["2026-11-20", "nov", 0],
  ]);
  // Nobody measured the time: it is left out instead of "0 min".
  assert.equal(P.amountText("en", 5, 0), "5 exercises");
});

test("months run from the first workout to this one", () => {
  assert.deepEqual(P.monthsWith([workout("2026-12-04"), workout("2026-10-30")], TODAY), ["2026-10-01", "2026-12-01"]);
  assert.deepEqual(P.monthsWith([], TODAY), ["2026-12-01"]);
});

test("each day says how often and when last", () => {
  const line = (lang, times, last) => P.dayLine(lang, { times, last }, TODAY);
  assert.equal(line("en", 0, null), "Not yet this month");
  assert.equal(line("en", 1, "2026-12-24"), "Once, today");
  assert.equal(line("en", 3, "2026-12-17"), "3 times, last on Thursday 17");
  assert.equal(line("en", 3, "2026-12-24"), "3 times, last today");
  assert.equal(line("tr", 3, "2026-12-17"), "3 kez, en son 17 Perşembe");
});

test("the program in use is this month's, else the newest before it", () => {
  const program = (monthStart, days = [{}]) => ({ id: monthStart, monthStart, days });
  const list = [program("2026-10-01"), program("2026-11-01"), program("2027-01-01")];
  assert.equal(programInUse(list, TODAY).id, "2026-11-01");
  assert.equal(programInUse([...list, program("2026-12-01")].sort((a, b) => a.monthStart.localeCompare(b.monthStart)), TODAY).id, "2026-12-01");
  assert.equal(programInUse([program("2026-12-01", [])], TODAY), null);
});

const row = (measured_on, over = {}) => ({
  id: measured_on,
  client_id: "c",
  measured_on,
  weight_kg: null,
  waist_cm: null,
  hip_cm: null,
  arm_cm: null,
  chest_cm: null,
  created_at: `${measured_on}T08:00:00Z`,
  ...over,
});

test("the newest measurement with the change since the one before", () => {
  const latest = M.latestMeasurements([
    row("2026-11-01", { weight_kg: 79.1, waist_cm: 88, chest_cm: 101 }),
    row("2026-12-01", { weight_kg: 78, waist_cm: 88, hip_cm: 98 }),
  ]);
  assert.equal(latest.date, "2026-12-01");
  assert.equal(latest.since, "2026-11-01");
  assert.deepEqual(latest.rows, [
    { key: "weight_kg", value: 78, change: -1.1, on: null },
    { key: "waist_cm", value: 88, change: 0, on: null },
    { key: "hip_cm", value: 98, change: null, on: null },
    // Not measured this time: the last known value, with its day.
    { key: "chest_cm", value: 101, change: null, on: "2026-11-01" },
  ]);
  assert.equal(M.latestMeasurements([]), null);
  assert.equal(M.latestMeasurements([row("2026-12-01", { weight_kg: 80 })]).since, null);
});

test("two on one day: the later one is the newest", () => {
  const latest = M.latestMeasurements([
    { ...row("2026-12-01", { weight_kg: 80 }), created_at: "2026-12-01T07:00:00Z" },
    { ...row("2026-12-01", { weight_kg: 78 }), id: "b", created_at: "2026-12-01T19:00:00Z" },
  ]);
  assert.equal(latest.rows[0].value, 78);
});

test("the monthly review knows the days trained: a day counts once, the daily routine and other months not at all", () => {
  const { daysTrained } = require("../src/lib/progress.ts");
  const { countedWorkouts } = require("../src/lib/workout-days.ts");
  const on = (day, over = {}) => ({ id: `${day}-${over.dayNumber ?? 1}`, program: "p", dayNumber: 1, dayTitle: "Upper body", day, seconds: 60, done: 3, finishedAt: Date.parse(`${day}T17:00:00Z`), exercises: null, ...over });
  const all = [on("2027-01-03"), on("2027-01-03", { dayNumber: 2, dayTitle: "Legs" }), on("2027-01-31"), on("2026-12-31"), on("2027-02-01"), on("2027-01-09", { dayNumber: 3, dayTitle: "Daily routine" })];
  const days = { p: [{ title: "Upper body", daily: false }, { title: "Legs", daily: false }, { title: "Daily routine", daily: true }] };
  assert.equal(daysTrained(countedWorkouts(all, days), "2027-01-01"), 2);
  assert.equal(daysTrained([], "2027-01-01"), 0, "nothing known: the client is asked");
});

test("numbers and days read naturally", () => {
  assert.deepEqual([-1.5, 0, 2].map((n) => M.changeText("en", n)), ["−1.5", "0", "+2"]);
  assert.equal(M.changeText("tr", -1.5), "−1,5");
  assert.equal(M.measuredOn("en", "2026-12-01", TODAY), "1 December");
  assert.equal(M.measuredOn("tr", "2025-12-01", TODAY), "1 Aralık 2025");
});
