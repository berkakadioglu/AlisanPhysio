/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Training records: what Alişan skips or changes, pain reports, and the
// phone's waiting list, from the tap to the row.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { adjustRows, applyAdjustments, parseAdjustments, replacementRow } = require("../src/lib/adjustments.ts");
const { liveReports, painReport, painState } = require("../src/lib/pain.ts");
const { addToOutbox, outboxKey, parseOutbox, serializeOutbox, withoutSent } = require("../src/lib/outbox.ts");
const R = require("../src/lib/records.ts");
const W = require("../src/lib/workout.ts");
const { viewDaysFromTraining } = require("../src/lib/programme-view.ts");

const PROGRAM = "11111111-1111-4111-8111-111111111111";
const LIB = "22222222-2222-4222-8222-222222222222";
const T0 = Date.parse("2026-12-10T17:00:00Z");
const row = (over) => ({ id: randomUUID(), name: "Chest Press Machine", sets: 3, reps: "8-12", instructions: null, media_url: null, library_id: LIB, day_id: "d", order_index: 0, program_id: PROGRAM, exercise_library: { youtube_url: "https://youtu.be/aaaaaaaaaaa" }, ...over });
/** The program as it comes from the database: every Save gives its rows new ids. */
const saved = () => viewDaysFromTraining([
  { id: randomUUID(), title: "Upper", exercises: [row(), row({ name: "Cat-Cow", library_id: null })] },
  { id: randomUUID(), title: "Lower", exercises: [row({ name: "Squat", library_id: "33333333-3333-4333-8333-333333333333" }), row()] },
], "en");
const FLOOR = { library_id: null, name: "Dumbbell Floor Press", video_url: "https://youtu.be/bbbbbbbbbbb", instructions: "**Goal:** Press.", sets: 4, reps: "10" };
const skip = (key, name) => ({ id: `s-${key}`, exercise_key: key, exercise_name: name, kind: "skip", replacement: null, message: null, created_at: "2026-12-10T18:00:00Z" });
const change = (key, name, replacement) => ({ ...skip(key, name), id: `c-${key}`, kind: "change", replacement });

test("a skip or change reaches every place of the exercise in the month, and nothing else", () => {
  const days = applyAdjustments(saved(), parseAdjustments([skip(LIB, "Chest Press Machine")]), "en");
  assert.deepEqual(days.map((d) => d.exercises.map((e) => Boolean(e.off))), [[true, false], [false, true]]);
  const changed = applyAdjustments(saved(), parseAdjustments([change(LIB, "Chest Press Machine", FLOOR)]), "en");
  for (const e of [changed[0].exercises[0], changed[1].exercises[1]]) {
    assert.equal(e.name, "Dumbbell Floor Press"); assert.equal(e.was, "Chest Press Machine"); assert.equal(e.videoId, "bbbbbbbbbbb");
    assert.equal(e.sets, 4); assert.equal(e.reps, "10"); assert.equal(e.libraryId, null); assert.ok(!e.off);
  }
  assert.equal(changed[0].exercises[1].name, "Cat-Cow");
  assert.equal(changed[0].exercises[0].key, saved()[0].exercises[0].key, "its place in the day stays");
});

test("the program saved again (new row ids) keeps its records: they name the exercise by its key", () => {
  const first = saved();
  const again = saved();
  const report = painReport({ id: randomUUID(), client_id: "c", program_id: PROGRAM, day_number: 1, day_title: "Upper", exercise_key: LIB, exercise_name: "Chest Press Machine", level: "lot", choice: null, words: null, reported_at: "2026-12-08T17:00:00Z", local_date: "2026-12-08", fine_at: null, seen_at: null, answer: null, answered_at: null });
  const own = { ...report, id: randomUUID(), key: "cat-cow", name: "Cat-Cow" };
  for (const days of [first, again]) {
    assert.equal(painState([report, own], days[1].exercises[1], { today: "2026-12-10", since: null }).before.id, report.id);
    assert.equal(painState([report, own], days[0].exercises[1], { today: "2026-12-10", since: null }).before.id, own.id);
    assert.equal(painState([report, own], days[1].exercises[0], { today: "2026-12-10", since: null }).before, null);
    assert.equal(applyAdjustments(days, parseAdjustments([skip("cat-cow", "Cat-Cow")]), "en")[0].exercises[1].off, true);
  }
  // It joined the library with that Save: the name still finds it.
  const joined = { ...again[0].exercises[1], libraryId: "44444444-4444-4444-8444-444444444444" };
  assert.equal(painState([own], joined, { today: "2026-12-10", since: null }).before.id, own.id);
});

test("a change that is skipped or changed again; two that point at each other end", () => {
  const twice = applyAdjustments(saved(), parseAdjustments([change(LIB, "Chest Press Machine", FLOOR), change("dumbbell floor press", "Dumbbell Floor Press", { ...FLOOR, name: "Push-up" })]), "en")[0].exercises[0];
  assert.equal(twice.name, "Push-up"); assert.equal(twice.was, "Dumbbell Floor Press"); assert.equal(twice.planned, "Chest Press Machine");
  const off = applyAdjustments(saved(), parseAdjustments([change(LIB, "Chest Press Machine", FLOOR), skip("dumbbell floor press", "Dumbbell Floor Press")]), "en")[0].exercises[0];
  assert.equal(off.name, "Dumbbell Floor Press"); assert.equal(off.off, true);
  const swap = [change("cat-cow", "Cat-Cow", { ...FLOOR, name: "Squat" }), change("squat", "Squat", { ...FLOOR, name: "Cat-Cow" })];
  assert.equal(applyAdjustments(saved(), parseAdjustments(swap), "en")[0].exercises[1].name, "Cat-Cow");
});

test("broken adjustments are left out; a snapshot survives the way there and back", () => {
  assert.deepEqual(parseAdjustments(null), []);
  assert.deepEqual(parseAdjustments([null, {}, change(LIB, "X", null), change(LIB, "X", { name: " " }), { ...skip(LIB, "X"), kind: "other" }]), []);
  const [parsed] = parseAdjustments([change(LIB, "Chest Press Machine", FLOOR)]);
  assert.deepEqual(replacementRow(parsed.replacement), FLOOR);
});

test("PDF rows: a change is printed, a skipped exercise is not", () => {
  const rows = [row(), row({ name: "Cat-Cow", library_id: null })].map((r) => ({ ...r, youtube_url: "https://youtu.be/aaaaaaaaaaa" }));
  assert.equal(adjustRows(rows, []), rows);
  assert.deepEqual(adjustRows(rows, parseAdjustments([skip(LIB, "Chest Press Machine")])).map((r) => r.name), ["Cat-Cow"]);
  const [printed] = adjustRows(rows, parseAdjustments([change(LIB, "Chest Press Machine", FLOOR)]));
  assert.equal(printed.name, "Dumbbell Floor Press"); assert.equal(printed.media_url, FLOOR.video_url); assert.equal(printed.youtube_url, null); assert.equal(printed.day_id, "d");
});

// ---------------------------------------------------------------------------
const draft = (over = {}) => ({ id: randomUUID(), program: PROGRAM, dayNumber: 1, dayTitle: "Upper", key: LIB, name: "Chest Press Machine", level: "little", choice: null, words: null, at: T0, day: "2026-12-10", ...over });
const known = (d, over = {}) => { const { program, ...rest } = d; return { ...rest, program, fineAt: null, seenAt: null, answer: null, answeredAt: null, ...over }; };
const PRESS = { name: "Chest Press Machine", libraryId: LIB };

test("reports on the phone lie over the server's; another level is new to Alişan again", () => {
  const a = draft();
  const server = [known(a, { seenAt: T0 + 5, answer: "Slowly." })];
  const words = liveReports(server, new Map([[a.id, { draft: { ...a, words: "Right shoulder" } }]]))[0];
  assert.equal(words.words, "Right shoulder"); assert.equal(words.seenAt, T0 + 5); assert.equal(words.answer, "Slowly.");
  assert.equal(liveReports(server, new Map([[a.id, { draft: { ...a, level: "stopped" } }]]))[0].seenAt, null);
  assert.deepEqual(liveReports(server, new Map([[a.id, null]])), []);
  const b = draft({ at: T0 + 1000 });
  assert.deepEqual(liveReports(server, new Map([[b.id, { draft: b }]])).map((r) => r.id), [b.id, a.id], "newest first");
  assert.equal(liveReports(server, new Map([[a.id, { fineAt: T0 + 9 }]]))[0].fineAt, T0 + 9);
  assert.deepEqual(liveReports([], new Map([["x", { fineAt: 1 }]])), [], "nothing is made up for a report nobody has");
});

test("this workout's report, or last time's question: until it is answered, and not for ever", () => {
  const old = known(draft({ day: "2026-12-08", at: T0 - 2 * 86_400_000 }));
  const at = (today, since = null, reports = [old]) => painState(reports, PRESS, { today, since });
  assert.equal(at("2026-12-08").now.id, old.id); assert.equal(at("2026-12-08").before, null);
  assert.equal(at("2026-12-09", old.at - 60_000).now.id, old.id, "a workout past midnight is still the same one");
  assert.equal(at("2026-12-10").before.id, old.id); assert.equal(at("2026-12-10").now, null);
  assert.equal(at("2027-03-01").before, null);
  assert.equal(at("2026-12-10", null, [{ ...old, fineAt: T0 }]).before, null, "fine today");
  const older = known(draft({ day: "2026-12-01", at: T0 - 9 * 86_400_000 }));
  assert.equal(at("2026-12-10", null, [older, { ...old, fineAt: T0 }]).before, null, "an older one does not come back");
});

// ---------------------------------------------------------------------------
const ASKS = ["Chest Press Machine", "Cat-Cow"].map((name, i) => W.exerciseAsk({ name, sets: 2, reps: "10", instructions: null, libraryId: i ? null : LIB }));
const DAY = { dayNumber: 1, dayTitle: "Upper" };
function finished(id = randomUUID()) {
  const s = W.workoutStep(W.newSession(ASKS), { type: "setAll", position: 0, done: true, now: T0 }, ASKS);
  return W.finishEntry(s, ASKS, { id, ...DAY }, T0 + 600_000);
}
const workout = (entry = finished()) => ({ kind: "workout", id: entry.id, program: PROGRAM, day: "2026-12-10", entry });

test("an exercise that hurts can be skipped, required or not: it is not missing and never ticked for the client", () => {
  let s = W.workoutStep(W.newSession(ASKS), { type: "tick", position: 1, now: T0 }, ASKS);
  assert.equal(W.workoutStep(s, { type: "skip", position: 0, now: T0 }, ASKS), s, "only because it hurts");
  s = W.workoutStep(s, { type: "skip", position: 0, hurts: true, now: T0 }, ASKS);
  assert.deepEqual(W.notTicked(s, ASKS), [1]);
  const all = W.workoutStep(s, { type: "finish", markRest: true, now: T0 + 1000 }, ASKS);
  assert.deepEqual(all.ticks, [0, 2]);
  const entry = W.finishEntry(all, ASKS, { id: "a", ...DAY }, T0 + 1000);
  assert.deepEqual(entry.exercises.map((e) => e.state), ["skipped", "done"]); assert.deepEqual([entry.done, entry.total], [1, 1]); assert.deepEqual(entry.leftOut, []);
  assert.equal(W.workoutStep(s, { type: "undo", position: 0, now: T0 }, ASKS).skipped[0], false);
});

test("a finished workout becomes one row with the client's own id, never one from the phone", () => {
  const item = R.recordFrom(JSON.parse(JSON.stringify(workout())));
  const made = R.workoutRow("me", item);
  assert.equal(made.client_id, "me"); assert.equal(made.program_id, PROGRAM); assert.equal(made.seconds, 600); assert.equal(made.local_date, "2026-12-10");
  assert.equal(made.started_at, "2026-12-10T17:00:00.000Z"); assert.equal(made.exercises_done, 1); assert.equal(made.exercises_total, 2);
  assert.deepEqual(made.exercises[0], { key: LIB, name: "Chest Press Machine", done: 2, asked: 2, state: "done" });
});

test("what is not a record is refused: old list entries, wrong shapes, foreign fields", () => {
  const entry = finished();
  const bad = [null, [], "x", {}, { kind: "other", id: entry.id }, { ...workout(entry), id: randomUUID() }, { ...workout(entry), program: "x" }, { ...workout(entry), day: "2026-13-01" },
    workout({ ...entry, id: null }), workout({ ...entry, exercises: null }), workout({ ...entry, startedAt: null }), workout({ ...entry, seconds: null }), workout({ ...entry, startedAt: entry.finishedAt + 1 }),
    { kind: "pain", id: "x", report: draft() }, { kind: "fine", id: randomUUID() }, { kind: "gone", id: 3 }, { kind: "open", program: PROGRAM, day: "yesterday" }];
  for (const item of bad) assert.equal(R.recordFrom(item), null, JSON.stringify(item)?.slice(0, 90));
  for (const over of [{ level: "huge" }, { choice: "x" }, { key: "" }, { program: null }, { day: "2026-02-30" }, { at: "now" }]) {
    const report = draft(over);
    assert.equal(R.recordFrom({ kind: "pain", id: report.id, report }), null, JSON.stringify(over));
  }
  const report = { ...draft({ words: "  Right shoulder  " }), seenAt: 1, answer: "I am fine", client_id: "someone" };
  const clean = R.recordFrom({ kind: "pain", id: report.id, report });
  assert.equal(clean.report.words, "Right shoulder"); assert.deepEqual(Object.keys(R.painInsert("me", clean.report)).sort(), ["choice", "client_id", "day_number", "day_title", "exercise_key", "exercise_name", "id", "level", "local_date", "program_id", "reported_at", "words"]);
  assert.equal(R.recordFrom({ kind: "pain", id: report.id, report: { ...report, words: "x".repeat(5000) } }).report.words.length, 1000);
  assert.equal(R.isFuture(workout(), T0), false); assert.equal(R.isFuture(workout(), T0 - 3 * 86_400_000), true);
});

test("the waiting list: newest state once, removing takes everything about a report along", () => {
  const a = draft();
  const pain = (report) => ({ kind: "pain", id: report.id, report });
  let list = addToOutbox([], workout());
  list = addToOutbox(list, pain(a));
  list = addToOutbox(list, { kind: "open", id: `${PROGRAM}:2026-12-10`, program: PROGRAM, day: "2026-12-10" });
  list = addToOutbox(list, pain({ ...a, level: "lot" }));
  assert.deepEqual(list.map((i) => i.kind), ["workout", "pain", "open"]); assert.equal(list[1].report.level, "lot");
  list = addToOutbox(list, { kind: "fine", id: a.id, at: T0 });
  const gone = addToOutbox(list, { kind: "gone", id: a.id });
  assert.deepEqual(gone.map((i) => i.kind), ["workout", "open", "gone"]);
  assert.deepEqual(parseOutbox(serializeOutbox(gone)), gone, "a round trip through the phone's storage");
  for (const raw of [null, "", "{", "{}", '[{"kind":"workout"}]']) assert.deepEqual(parseOutbox(raw), []);
  assert.notEqual(outboxKey("a"), outboxKey("b"));
});

test("sent: only what arrived leaves the list, and a report changed on the way is sent again", () => {
  const a = draft();
  const sent = [workout(), { kind: "pain", id: a.id, report: a }];
  assert.deepEqual(withoutSent(sent, sent, sent.map(R.recordKey)), []);
  assert.deepEqual(withoutSent(sent, sent, [R.recordKey(sent[1])]), [sent[0]]);
  const now = addToOutbox(sent, { kind: "pain", id: a.id, report: { ...a, level: "stopped" } });
  assert.deepEqual(withoutSent(now, sent, sent.map(R.recordKey)), [now[1]]);
});

test("a refused write waits when it can work later, and is dropped when it never will", () => {
  for (const code of ["PGRST205", "PGRST204", "PGRST301", "57014", "", undefined]) assert.equal(R.refusal({ code }), "later", String(code));
  for (const code of ["42501", "23514", "23503", "22P02"]) assert.equal(R.refusal({ code }), "never", code);
  assert.equal(R.isMissing({ code: "PGRST205" }), true); assert.equal(R.isMissing({ code: "57014" }), false); assert.equal(R.isMissing(null), false);
});

test("phone and server records are one list: the same workout once, the phone's version of it", () => {
  const mine = finished();
  const other = { ...finished(), finishedAt: T0 + 9_000_000 };
  const thin = (e) => ({ ...e, exercises: null, leftOut: [] });
  const all = W.mergeLogs([mine], [thin(other), thin(mine)]);
  assert.deepEqual(all.map((e) => e.id), [other.id, mine.id]); assert.ok(all[1].exercises);
});

test("the bell says who, what and how much in the reader's language; other messages stay as they were written", () => {
  const { notificationLink, notificationText } = require("../src/lib/notification-text.ts");
  const params = { report_id: randomUUID(), client_id: PROGRAM, client_name: "Deniz Çelik", exercise: "Cat-Cow", level: "lot" };
  const pain = { type: "pain_report", title: "Cat-Cow", body: null, link: null, params };
  assert.deepEqual(notificationText("en", pain), { title: "Deniz Çelik reported pain", body: "Cat-Cow, a lot" });
  assert.deepEqual(notificationText("tr", pain), { title: "Deniz Çelik ağrı bildirdi", body: "Cat-Cow, çok" });
  assert.deepEqual(notificationText("en", { ...pain, params: null }), { title: "Pain report", body: "Cat-Cow" });
  assert.match(notificationLink(pain), /^\/admin\//);
  assert.equal(notificationLink({ ...pain, params: { report_id: "../x" } }), "/admin/pain-reports");
  assert.deepEqual(notificationText("tr", { type: "manual", title: "Holiday", body: "Back on Monday.", params: null }), { title: "Holiday", body: "Back on Monday." });
});

test("both PDFs of a program leave out what is skipped and print what was changed", () => {
  const fs = require("node:fs"); const path = require("node:path");
  const read = (rel) => fs.readFileSync(path.join(__dirname, "../src", rel), "utf8");
  assert.match(read("app/admin/export/program/[id]/route.ts"), /groupIntoDays\(dayRows \?\? \[\], adjustRows\(exercises, adjustments\)\)/);
  assert.match(read("app/p/[token]/pdf/route.ts"), /day\.exercises\.filter\(\(exercise\) => !exercise\.off\)/);
});
