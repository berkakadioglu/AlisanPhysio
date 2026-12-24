/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The daily routine for the client: a day's ticks (midnight, two phones,
// offline, undo), what is said about it, and that it counts nowhere.
require("./load-ts.cjs");
require.extensions[".css"] = (module) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, name) => String(name) }) };
};
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const D = require("../src/lib/daily.ts");
const O = require("../src/lib/outbox.ts");
const { dailyItem } = require("../src/lib/records.ts");
const { countedWorkouts, dailyDay, workoutDays } = require("../src/lib/workout-days.ts");
const { oftenLeftOut, perDay, totals } = require("../src/lib/client-training.ts");
const P = require("../src/lib/progress.ts");
const { trainingWeek } = require("../src/lib/week.ts");
const { trainingDays } = require("../src/lib/program-detail.ts");
const { viewDaysFromTraining } = require("../src/lib/programme-view.ts");
const { parseSharedProgram } = require("../src/lib/shared-program.ts");
const { applyAdjustments, parseAdjustments } = require("../src/lib/adjustments.ts");
const { groupIntoDays } = require("../src/lib/pdf/build.ts");
const { dayHeading } = require("../src/lib/pdf/program-pdf.tsx");
const { takeUp } = require("../src/lib/workout-keep.ts");
const W = require("../src/lib/workout.ts");

const SRC = path.join(__dirname, "../src");
const PROGRAM = "9a8b7c6d-aaaa-4bbb-8ccc-ddddeeeeffff";
const THU = "2026-12-24";
const NOW = Date.UTC(2026, 11, 24, 7);
const routine = (n = 3, off = []) => ({ keys: Array.from({ length: n }, (_, i) => `e${i}`), off: Array.from({ length: n }, (_, i) => off.includes(i)) });
const check = (over = {}) => ({ day: THU, program: PROGRAM, done: ["e0", "e1", "e2"], total: 3, all: true, at: NOW, ...over });

// ---------------------------------------------------------------------------
// One day

test("the circle: one tap is all of it, a second takes it back; single ones count up, and the last one makes it done", () => {
  const r = routine();
  let day = null;
  const tap = (ticked, now) => (day = D.dailyCheck(r, ticked, { day: THU, program: PROGRAM, now, before: day }));
  assert.deepEqual(D.dailyState(r, null), { ticked: [false, false, false], done: 0, total: 3, all: false });
  tap(D.tapAll(r, D.dailyState(r, day)), NOW);
  assert.deepEqual([day.done, day.total, day.all], [["e0", "e1", "e2"], 3, true]);
  tap(D.tapAll(r, D.dailyState(r, day)), NOW + 1000);
  assert.deepEqual([day.done, day.all], [[], false]);
  tap(D.tapOne(D.dailyState(r, day), 1), NOW + 2000);
  assert.deepEqual([day.done, D.dailyState(r, day).done, day.all], [["e1"], 1, false]);
  // Half done: the circle finishes the rest.
  tap(D.tapAll(r, D.dailyState(r, day)), NOW + 3000);
  assert.equal(day.all, true);
  tap(D.tapOne(D.dailyState(r, day), 0), NOW + 4000);
  tap(D.tapOne(D.dailyState(r, day), 0), NOW + 5000);
  assert.equal(day.all, true, "the last one ticked");
  // A clock that went back still makes a later change.
  const before = day.at;
  tap([false, false, false], NOW - 60_000);
  assert.ok(day.at > before);
});

test("what Alişan skipped, or hurts today, is not missing", () => {
  const r = routine(3, [1]);
  assert.equal(D.dailyState(r, { done: ["e0", "e2"] }).all, true);
  assert.deepEqual(D.tapAll(r, D.dailyState(r, null)), [true, false, true], "and never ticked by the circle");
  const all = D.dailyCheck(r, [true, false, true], { day: THU, program: PROGRAM, now: NOW });
  assert.deepEqual([all.total, all.all], [2, true]);
  assert.equal(D.dailyState(routine(3, [0, 1, 2]), null).all, false, "nothing to do is not done");
});

test("the ticks belong to the exercises, not to their places or ids; the same one twice has two", () => {
  const list = [{ name: "Cat-Cow", libraryId: "L1" }, { name: "Bird Dog", libraryId: null }, { name: "Cat-Cow", libraryId: "L1" }];
  const keys = D.routineKeys(list);
  assert.deepEqual(keys, ["L1", "bird dog", "L1#2"]);
  // Alişan put another one in front: what was ticked stays ticked, the new one is open.
  const now = { keys: D.routineKeys([{ name: "New", libraryId: null }, ...list]), off: [false, false, false, false] };
  assert.deepEqual(D.dailyState(now, { done: keys }).ticked, [false, true, true, true]);
  assert.equal(D.dailyState(now, { done: keys }).all, false);
});

test("midnight: another day starts empty, and yesterday stays in the week", () => {
  const r = routine();
  const checks = [check()];
  assert.equal(D.dailyState(r, checks.find((c) => c.day === THU)).all, true);
  const friday = checks.find((c) => c.day === "2026-12-25");
  assert.deepEqual([D.dailyState(r, friday).done, D.dailyState(r, friday).all], [0, false]);
  assert.equal(D.daysThisWeek(checks, "2026-12-25"), 1);
  assert.equal(D.daysThisWeek(checks, "2026-12-28"), 0, "Monday: a new week");
});

test("two phones, offline and back: of two states of a day the later change wins, whatever arrives first", () => {
  const morning = check({ done: ["e0"], all: false, at: NOW });
  const evening = check({ done: [], all: false, at: NOW + 9 });
  assert.deepEqual(D.mergeChecks([morning], [evening]), [evening], "what was taken back stays taken back");
  assert.deepEqual(D.mergeChecks([evening], [morning]), [evening]);
  const other = check({ day: "2026-12-23" });
  assert.deepEqual(D.mergeChecks([other], [morning]).map((c) => c.day), [THU, "2026-12-23"], "newest day first");
  const many = Array.from({ length: 60 }, (_, i) => check({ day: new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10) }));
  assert.equal(D.mergeChecks(many, []).length, D.DAYS_KEPT);
});

test("the waiting list keeps one state per day, the newest; another tab's later one is not lost", () => {
  const first = O.addToOutbox([], dailyItem(check({ done: ["e0"], all: false })));
  const second = O.addToOutbox(first, dailyItem(check({ at: NOW + 1 })));
  assert.deepEqual(second.map((i) => [i.id, i.check.all]), [[THU, true]]);
  assert.deepEqual(O.addToOutbox(second, dailyItem(check({ done: [], all: false, at: NOW }))), second);
  assert.equal(O.addToOutbox(second, dailyItem(check({ day: "2026-12-25", at: NOW + 86_400_000 }))).length, 2);
  // Through the phone's storage and back.
  assert.deepEqual(O.parseOutbox(O.serializeOutbox(second)), second);
  // Changed while it was on its way: the new state still waits.
  const third = O.addToOutbox(second, dailyItem(check({ done: [], all: false, at: NOW + 2 })));
  assert.deepEqual(O.withoutSent(third, second, [`daily:${THU}`]), third);
  assert.deepEqual(O.withoutSent(second, second, [`daily:${THU}`]), []);
});

test("the phone's list survives broken data", () => {
  assert.deepEqual(D.parseChecks(null), []);
  assert.deepEqual(D.parseChecks("{"), []);
  assert.deepEqual(D.parseChecks('{"a":1}'), []);
  assert.deepEqual(D.parseChecks(JSON.stringify([check(), { day: "x" }, null, { ...check({ day: "2026-12-23" }), at: "now" }])), [check()]);
  assert.deepEqual(D.checkOfRow({ local_date: THU, program_id: null, done: ["e0"], total: 3, all_done: false, changed_at: new Date(NOW).toISOString() }), check({ program: "", done: ["e0"], all: false }));
});

// ---------------------------------------------------------------------------
// What it says

test("the line under it: how much, about how long, how far, how often; never a streak", () => {
  const r = routine();
  const say = (lang, state, over = {}) => D.routineLine(lang, state, { written: false, minutes: 8, week: 4, ...over });
  assert.equal(say("en", D.dailyState(r, null)), "3 exercises, about 8 min");
  assert.equal(say("tr", D.dailyState(r, null)), "3 hareket, yaklaşık 8 dk");
  assert.equal(say("en", D.dailyState(r, null), { minutes: null }), "3 exercises");
  assert.equal(say("en", D.dailyState(routine(1), null), { minutes: null }), "1 exercise");
  assert.equal(say("en", D.dailyState(r, { done: ["e1"] })), "1 / 3");
  assert.equal(say("en", D.dailyState(r, check())), "Done on 4 days this week");
  assert.equal(say("en", D.dailyState(r, check()), { week: 1 }), "Done on 1 day this week");
  assert.equal(say("tr", D.dailyState(r, check())), "Bu hafta 4 gün yapıldı");
  assert.equal(say("en", D.dailyState(routine(1), null), { written: true, minutes: null }), "Written by Alişan");
});

test("about how long: from sets, reps, sides, holds and seconds; one that does not say makes it unknown", () => {
  const ex = (sets, reps, over = {}) => ({ name: "x", sets, reps, instructions: null, ...over });
  assert.equal(D.routineMinutes([ex(1, "8-10 reps each side"), ex(1, "8-10 reps each side"), ex(1, "10 reps"), ex(1, "6-8 reps"), ex(2, "8-10 reps"), ex(1, "6 reps each side"), ex(1, "8 reps each side")]), 7);
  assert.equal(D.routineMinutes([ex(2, "45 sec hold")]), 2);
  assert.equal(D.routineMinutes([ex(1, "3 min each side")]), 6);
  assert.equal(D.routineMinutes([ex(1, "10 reps, 5 sec hold")]), 2);
  assert.equal(D.routineMinutes([ex(1, "10 reps"), ex(null, null)]), null);
  assert.equal(D.routineMinutes([ex(1, "10 reps"), ex(null, null, { off: true })]), 1, "what is skipped takes no time");
  assert.equal(D.routineMinutes([]), null);
});

test("Alişan's row: how many days of the month, and when last", () => {
  const days = (...list) => list.map((day) => ({ day, all: true }));
  assert.equal(D.monthText("en", [...days("2026-12-01", "2026-12-23", THU), { day: "2026-12-22", all: false }, ...days("2026-11-30")], "2026-12-01", THU), "Done on 3 days in December, last today");
  assert.equal(D.monthText("en", days("2026-12-23"), "2026-12-01", THU), "Done on 1 day in December, yesterday");
  assert.equal(D.monthText("en", days("2026-12-02", "2026-12-21"), "2026-12-01", THU), "Done on 2 days in December, last on Monday");
  assert.equal(D.monthText("en", days("2026-11-02", "2026-11-03"), "2026-11-01", THU), "Done on 2 days in November, last on 3 November");
  assert.equal(D.monthText("en", [], "2026-12-01", THU), "Not done yet in December");
  assert.equal(D.monthText("tr", days("2026-12-01", THU), "2026-12-01", THU), "Aralık ayında 2 gün yapıldı, en son bugün");
});

// ---------------------------------------------------------------------------
// It counts nowhere

const EX = (id, day_id, name, order_index = 0) => ({ id, day_id, name, sets: 3, reps: "10", instructions: null, media_url: null, order_index, library_id: null, exercise_library: null });
const DAYS = [
  { id: "d", title: "Daily Yoga", order_index: 0, is_daily: true },
  { id: "u", title: "Upper", order_index: 1 },
  { id: "l", title: "Lower", order_index: 2 },
];
const VIEW = viewDaysFromTraining(trainingDays(DAYS, [EX("1", "d", "Cat-Cow"), EX("2", "u", "Press"), EX("3", "l", "Squat"), EX("4", null, "Walk")], "en"), "en");

test("the days: the routine is the last, whatever its place was, and the workouts keep their numbers", () => {
  assert.deepEqual(VIEW.map((d) => [d.title, Boolean(d.daily)]), [["Upper", false], ["Lower", false], ["Day 3", false], ["Daily Yoga", true]]);
  assert.deepEqual(workoutDays(VIEW).map((d) => d.title), ["Upper", "Lower", "Day 3"]);
  // What Alişan skipped or changed applies to it too.
  const [skip] = parseAdjustments([{ exercise_key: "cat-cow", exercise_name: "Cat-Cow", kind: "skip", replacement: null }]);
  assert.equal(dailyDay(applyAdjustments(VIEW, [skip], "en")).exercises[0].off, true);
  // A database from before 0028 has no mark: a day like the others, in its place.
  const before = DAYS.map(({ is_daily, ...day }) => (void is_daily, day));
  assert.deepEqual(trainingDays(before, [], "en").map((d) => d.title), ["Daily Yoga", "Upper", "Lower"]);
  assert.ok(trainingDays(before, [], "en").every((d) => !d.daily));
});

test("the private link and the PDF: a section of its own after the days, without a number", () => {
  const e = { name: "Cat-Cow", sets: 1, reps: "10", instructions: null, media_url: null, library_video_url: null };
  const shared = parseSharedProgram({ kind: "client", title: "December 2026", month_start_date: "2026-12-01", notes: null, first_name: "Ada", ungrouped: [], days: [{ title: "", is_daily: true, exercises: [e] }, { title: "", is_daily: false, exercises: [e] }] }, "en");
  assert.deepEqual(shared.days.map((d) => [d.title, Boolean(d.daily)]), [["Day 1", false], ["Daily routine", true]]);
  const pdf = groupIntoDays(DAYS, [EX("1", "d", "Cat-Cow"), EX("2", "u", "Press"), EX("4", null, "Walk")]);
  assert.deepEqual(pdf.map((d, i) => dayHeading(d, i, "en")), ["Upper", "Day 2", "Daily routine"]);
  assert.deepEqual(pdf.map((d, i) => dayHeading(d, i, "tr")).at(-1), "Günlük rutin");
});

test("no number anywhere changes, however often the routine was done, now or before it was one", () => {
  const at = (day) => new Date(`${day}T10:00:00`).getTime();
  const w = (day, dayNumber, dayTitle, over = {}) => ({ id: `${day}-${dayNumber}`, program: PROGRAM, dayNumber, dayTitle, day, seconds: 2400, done: 9, finishedAt: at(day), exercises: [{ key: "press", name: "Press", done: 0, asked: 3, state: "none" }], ...over });
  const real = [w("2026-12-22", 1, "Upper"), w("2026-12-21", 2, "Lower"), w("2026-12-17", 1, "Upper"), w("2026-12-15", 1, "Upper"), w("2026-12-10", 1, "Upper"), w("2026-11-26", 1, "Upper")];
  // Recorded as workouts while the routine was a day like the others (first or third), also today.
  const once = Array.from({ length: 20 }, (_, i) => w(`2026-12-${String(5 + i).padStart(2, "0")}`, i % 2 ? 1 : 3, "Daily Yoga", { id: `daily-${i}`, seconds: 9, done: 1 }));
  const days = { [PROGRAM]: VIEW };
  const titles = workoutDays(VIEW).map((d) => d.title);
  const exercises = [{ name: "Press", libraryId: null, optional: false }];
  const numbers = (list) => {
    const counted = countedWorkouts(list, days);
    return {
      week: trainingWeek("en", counted.map((x) => x.day), THU),
      story: P.weekStory("en", counted, THU),
      months: P.monthsWith(counted, THU),
      month: totals(counted, "2026-12-01", "2026-12-31"),
      days: perDay(counted, PROGRAM, titles),
      leftOut: oftenLeftOut(counted, PROGRAM, workoutDays(VIEW).map((d) => ({ title: d.title, exercises }))),
      last: counted.find(() => true).day,
    };
  };
  assert.deepEqual(numbers([...real, ...once].sort((a, b) => b.finishedAt - a.finishedAt)), numbers(real));
  assert.equal(numbers(real).month.workouts, 5);
});

test("an unfinished workout of a day that is the routine now is like one whose day is gone", () => {
  const asks = [W.exerciseAsk({ name: "Cat-Cow", sets: 1, reps: "10", instructions: null })];
  const session = { ...W.workoutStep(W.newSession(asks), { type: "tick", position: 0, now: NOW }, asks), id: "w" };
  const raw = W.serializeSession(session, W.dayFingerprint(["Cat-Cow"]), { title: "Daily Yoga", asks });
  const now = workoutDays(VIEW).map((day) => ({ title: day.title, print: W.dayFingerprint(day.exercises.map((e) => e.name)), asks: day.exercises.map(W.exerciseAsk) }));
  const { sessions, closed } = takeUp([{ dayNumber: 3, raw }], now, NOW + 1000, () => "new");
  assert.deepEqual(sessions, {});
  assert.deepEqual(closed.map((e) => [e.id, e.dayTitle]), [["w", "Daily Yoga"]], "written down, and then not counted");
  assert.deepEqual(countedWorkouts([{ program: PROGRAM, ...closed[0] }], { [PROGRAM]: VIEW }), []);
});

test("every place that counts asks lib/workout-days", () => {
  const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");
  for (const rel of [
    "components/client-home/client-home.tsx",
    "components/client-home/programs-sheet.tsx",
    "components/programme-view/use-programme.ts",
    "components/programme-view/programme-view.tsx",
    "components/progress/progress-view.tsx",
    "lib/progress-data.ts",
    "lib/client-page-data.ts",
    "lib/shelf-data.ts",
    "lib/site-program.ts",
    "lib/site-viewer.ts",
    "app/admin/clients/[id]/page.tsx",
  ]) assert.match(read(rel), /from "@\/lib\/workout-days"/, rel);
  // Nothing of the staff preview or the private link is sent.
  assert.match(read("components/programme-view/programme-view.tsx"), /useDaily\(\{ day, program: scope \?\? "", scope, today: /);
  assert.match(read("components/client-home/client-home.tsx"), /scope=\{readOnly \? previewScope\(programId\) : /);
  assert.match(read("components/client-home/client-home.tsx"), /const recorder = readOnly \|\| client\.staff \? null : client\.id;/);
});
