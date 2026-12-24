/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The switch "Daily routine" in the editor: one per program, always the last
// day, part of saving, copying and saved days (migration 0028).
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const ops = require("../src/app/admin/editor/day-ops.ts");
const { editorDays } = require("../src/lib/program-editor-data.ts");
const { loadDailyReady } = require("../src/lib/program-editor-loader.ts");
const { daysFromPicks, pickPlaces } = require("../src/lib/saved-day-picks.ts");
const { isWritten } = require("../src/lib/daily.ts");
const { dailyLast, dailyDay, workoutDays, counts, countedWorkouts } = require("../src/lib/workout-days.ts");

const ex = (name, extra = {}) => ({ name, sets: 3, reps: "8-12", instructions: null, media_url: null, library_id: null, ...extra });
const day = (title, extra = {}) => ({ title, sourceTemplateLabel: null, sourceTemplateId: null, exercises: [ex(`${title} press`)], ...extra });
const start = (...days) => ops.initialDays(days);
const list = (days) => days.map((d) => (d.daily ? `[${d.title}]` : d.title)).join(" ");
const keyOf = (days, title) => days.find((d) => d.title === title).key;
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("on: the day goes to the end; for a second day the first is an ordinary one again; off: a day like the others", () => {
  let days = start(day("Yoga"), day("Upper"), day("Lower"));
  const input = JSON.stringify(days);
  let turned = ops.setDaily(days, keyOf(days, "Yoga"), true);
  assert.equal(list(turned.days), "Upper Lower [Yoga]");
  assert.equal(turned.before, null);
  assert.equal(JSON.stringify(days), input, "the input is not changed");
  days = turned.days;
  turned = ops.setDaily(days, keyOf(days, "Upper"), true);
  assert.equal(list(turned.days), "Lower Yoga [Upper]");
  assert.equal(turned.before.title, "Yoga", "so that the editor can say it");
  days = turned.days;
  turned = ops.setDaily(days, keyOf(days, "Upper"), false);
  assert.equal(list(turned.days), "Lower Yoga Upper");
  assert.equal(turned.before, null);
});

test("nothing ever goes after the daily routine: moving, adding, duplicating, inserting", () => {
  const days = start(day("Upper"), day("Lower"), day("Yoga", { daily: true }));
  assert.equal(list(ops.moveDay(days, keyOf(days, "Lower"), 1)), "Upper Lower [Yoga]");
  assert.equal(list(ops.moveDay(days, keyOf(days, "Yoga"), -1)), "Upper Lower [Yoga]");
  assert.equal(list(ops.moveDay(days, keyOf(days, "Lower"), -1)), "Lower Upper [Yoga]");
  assert.equal(list(ops.appendDay(days).days), "Upper Lower  [Yoga]");
  assert.equal(list(ops.duplicateDay(days, keyOf(days, "Yoga")).days), "Upper Lower Yoga [Yoga]", "the copy of the routine is a workout");
  assert.equal(list(ops.insertDayAtEnd(days, day("Core")).days), "Upper Lower Core [Yoga]");
  assert.equal(list(ops.insertDayAtEnd(days, day("Mobility", { daily: true })).days), "Upper Lower Mobility [Yoga]", "a second routine comes in as an ordinary day");
  assert.equal(list(ops.insertDayAtEnd(start(day("Upper")), day("Mobility", { daily: true })).days), "Upper [Mobility]");
  const gone = ops.removeDay(days, keyOf(days, "Yoga"));
  assert.equal(list(gone.days), "Upper Lower");
  assert.equal(gone.selectedKey, keyOf(days, "Lower"));
});

test("the mark is an unsaved change, and every day of a save says whether it is the routine", () => {
  const days = start(day("Upper"), day("Yoga"));
  const snapshot = (d) => ops.editorSnapshot({ title: "", monthStartDate: "", notes: "", days: d });
  const on = ops.setDaily(days, keyOf(days, "Yoga"), true).days;
  assert.notEqual(snapshot(on), snapshot(days));
  assert.equal(snapshot(ops.setDaily(on, keyOf(on, "Yoga"), false).days), snapshot(days));
  assert.deepEqual(ops.toSaveDays(on).map((d) => d.daily), [false, true]);
  assert.deepEqual(ops.toExportDays(on).map((d) => d.daily), [undefined, true]);
});

test("loading: wherever it was written, it is the last; copied to another month it keeps the mark", () => {
  const rows = [
    { id: "a", title: "Daily Yoga", order_index: 0, is_daily: true },
    { id: "b", title: "Upper", order_index: 1, is_daily: false },
    { id: "c", title: "Lower", order_index: 2 },
  ];
  const loaded = editorDays(rows, [{ ...ex("Cat-Cow"), day_id: "a", order_index: 0 }, { ...ex("Walk"), day_id: null, order_index: 1 }], "Other");
  assert.equal(list(loaded), "Upper Lower Other [Daily Yoga]");
  assert.equal(loaded.at(-1).moved, true, "its place in the database is another one until the next save");
  const again = ops.initialDays(ops.asEditorDays(loaded));
  assert.equal(list(again), "Upper Lower Other [Daily Yoga]");
  assert.deepEqual(ops.toSaveDays(again).map((d) => [d.title, d.daily]), [["Upper", false], ["Lower", false], ["Other", false], ["Daily Yoga", true]]);
  // In its place already: nothing to remember.
  assert.equal(editorDays([rows[1], { ...rows[0], order_index: 5 }], [], "Other").at(-1).moved, undefined);
});

test("saved days: the first daily one is the routine and stands last, others are ordinary days", () => {
  const saved = (n, title, is_daily) => ({ id: uuid(n), title, created_at: "", updated_at: "", deleted_at: null, source_label: null, ...(is_daily && { is_daily }), exercises: [] });
  const library = [saved(1, "Mobility", true), saved(2, "Upper"), saved(3, "Yoga", true)];
  const { days } = daysFromPicks([uuid(1), uuid(2), "blank", uuid(3)], library);
  assert.equal(list(days), "Upper  Yoga [Mobility]");
  const picks = [{ key: "a", id: uuid(1) }, { key: "b", id: uuid(2) }, { key: "c", id: null }, { key: "d", id: uuid(3) }];
  assert.deepEqual(pickPlaces(picks, library), ["daily", 1, 2, 3]);
  assert.deepEqual(pickPlaces(picks, library, { first: 4, hasDaily: true }), [4, 5, 6, 7]);
});

test("a routine that is one exercise with only text", () => {
  const text = { sets: null, reps: null, instructions: "Pelvic tilt, 1 × 10. Then the wall curl.", video: false };
  assert.equal(isWritten([text]), true);
  assert.equal(isWritten([{ ...text, sets: 1, reps: " " }]), true, "one set of a text is still a text");
  assert.equal(isWritten([{ ...text, video: true }]), false);
  assert.equal(isWritten([{ ...text, reps: "10 reps" }]), false);
  assert.equal(isWritten([{ ...text, sets: 3 }]), false);
  assert.equal(isWritten([{ ...text, instructions: null }]), false);
  assert.equal(isWritten([text, text]), false);
  assert.equal(isWritten([]), false);
});

// ---------------------------------------------------------------------------
// The server actions

const load = (path, db) => {
  const original = Module._load;
  Module._load = function (request, parent, main) {
    if (request === "@/lib/admin-auth") return { requireStaff: async () => ({ supabase: db }), requireAdmin: async () => ({ supabase: db }) };
    if (request === "@/lib/supabase/admin") return { createAdminClient: () => { throw new Error("service role must not be used"); } };
    if (request === "@/lib/i18n-server") return { getLang: async () => "en" };
    if (request === "next/cache") return { revalidatePath: () => {} };
    return original.call(this, request, parent, main);
  };
  delete require.cache[require.resolve(path)];
  try {
    return require(path);
  } finally {
    Module._load = original;
  }
};

test("saveProgram: every day carries its mark; one from an editor that does not know it carries none, so the title decides", async () => {
  const rpcs = [];
  const { saveProgram } = load("../src/app/admin/actions.ts", { async rpc(name, input) { rpcs.push(input); return { data: uuid(9), error: null }; } });
  const save = (days) => saveProgram({ kind: "catalog", clientId: null, title: "Strength", monthStartDate: null, notes: "", days });
  assert.equal((await save(ops.toSaveDays(start(day("Upper"), day("Yoga", { daily: true }))))).ok, true);
  assert.deepEqual(rpcs[0].p_days.map((d) => d.is_daily), [false, true]);
  assert.ok(rpcs[0].p_days.every((d) => !("daily" in d)));
  const old = ops.toSaveDays(start(day("Upper"), day("Daily physio"))).map((d) => ({ title: d.title, exercises: d.exercises }));
  await save(old);
  assert.ok(rpcs[1].p_days.every((d) => !("is_daily" in d)), "a tab from before the deploy");
});

test("saved days: the mark travels with the exercises, and an update never takes it away", async () => {
  const rpcs = [];
  const titles = { select: () => titles, eq: () => titles, is: () => titles, not: () => titles, order: () => titles, range: () => titles, returns: async () => ({ data: [], error: null }) };
  const db = { from: () => titles, async rpc(name, input) { rpcs.push([name, input.p_exercises]); return { data: uuid(5), error: null }; } };
  const actions = load("../src/app/admin/template-actions.ts", db);
  await actions.saveTemplate({ title: "Mobility", daily: true, exercises: [ex("Cat-Cow"), ex("Row")] });
  await actions.saveDayAsTemplate({ title: "Upper", daily: false, exercises: [ex("Row")], sourceLabel: null });
  await actions.updateSavedDay({ id: uuid(5), exercises: [ex("Row")] });
  await actions.updateSavedDay({ id: uuid(5), daily: true, exercises: [ex("Row")] });
  assert.deepEqual(rpcs.map(([name, list]) => [name, list.map((e) => e.is_daily)]), [
    ["save_day_template", [true, true]],
    ["save_day_template", [false]],
    ["update_day_template", [undefined]],
    ["update_day_template", [true]],
  ]);
});

test("before 0028 there is no switch", async () => {
  const db = (error) => ({ from: () => ({ select: () => ({ limit: async () => ({ data: null, error }) }) }) });
  assert.equal(await loadDailyReady(db(null)), true);
  assert.equal(await loadDailyReady(db({ code: "42703", message: "column program_days.is_daily does not exist" })), false);
});

// ---------------------------------------------------------------------------
// lib/workout-days: which days are workouts

test("workouts are the days that are not the routine, and keep their numbers", () => {
  const days = [{ title: "Yoga", daily: true }, { title: "Upper" }, { title: "Lower", daily: false }];
  assert.deepEqual(dailyLast(days).map((d) => d.title), ["Upper", "Lower", "Yoga"]);
  assert.deepEqual(workoutDays(days).map((d) => d.title), ["Upper", "Lower"]);
  assert.equal(dailyDay(days).title, "Yoga");
  assert.equal(dailyDay([{ title: "Upper" }]), null);
});

test("a workout recorded for a day that is the routine now is kept, but does not count", () => {
  const days = { now: [{ title: "Upper" }, { title: "Lower" }, { title: "Daily Yoga", daily: true }], old: [{ title: "Daily Yoga" }] };
  const w = (program, dayNumber, dayTitle) => ({ program, dayNumber, dayTitle });
  assert.equal(counts(w("now", 1, "Upper"), days), true);
  assert.equal(counts(w("now", 3, "Daily Yoga"), days), false);
  assert.equal(counts(w("now", 1, "daily yoga "), days), false, "it stood first then");
  assert.equal(counts(w("now", 3, "Mobility"), days), false, "renamed: the day with its number");
  assert.equal(counts(w("now", 7, "Gone"), days), true);
  assert.equal(counts(w("old", 1, "Daily Yoga"), days), true, "in a program without a routine a day is a day");
  assert.equal(counts(w(null, 3, "Daily Yoga"), days), true, "of a program that is gone nobody knows");
  assert.equal(counts(w("elsewhere", 3, "Daily Yoga"), days), true);
  assert.equal(countedWorkouts([w("now", 1, "Upper"), w("now", 3, "Daily Yoga")], days).length, 1);
});
