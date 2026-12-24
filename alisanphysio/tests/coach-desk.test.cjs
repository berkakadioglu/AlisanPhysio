/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Alişan's client page and pain reports: a month of workouts, what is often
// left out, and which exercise of the program a report is about.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const T = require("../src/lib/client-training.ts");
const D = require("../src/lib/pain-desk.ts");
const { monthGrid } = require("../src/lib/week.ts");
const { viewDays } = require("../src/lib/programme-view.ts");
const fs = require("node:fs");
const path = require("node:path");
const { notificationLink } = require("../src/lib/notification-text.ts");

const P = "p1";
let clock = 0;
const workout = (day, dayNumber, dayTitle, over = {}) => ({
  program: P, day, dayNumber, dayTitle, seconds: 1800, done: 10, finishedAt: ++clock, exercises: null, ...over,
});

test("a month: workouts, exercises and time; the grid starts on a Monday", () => {
  const all = [workout("2026-11-30", 1, "Upper"), workout("2026-12-02", 1, "Upper"), workout("2026-12-31", 2, "Lower", { done: 5, seconds: 60 })];
  assert.deepEqual(T.totals(all, "2026-12-01", "2026-12-31"), { workouts: 2, exercises: 15, seconds: 1860 });
  const grid = monthGrid("en", "2026-12-01", { trained: ["2026-12-02", "2026-12-04"], opened: ["2026-12-02", "2026-12-12"], today: "2026-12-19" });
  assert.equal(grid.blanks, 1, "1 December 2026 is a Tuesday");
  assert.equal(grid.days.length, 31);
  assert.deepEqual(grid.days.filter((d) => d.state).map((d) => [d.date, d.state]), [[2, "trained"], [4, "trained"], [12, "opened"]]);
  assert.deepEqual(grid.days.filter((d) => d.today).map((d) => d.date), [19]);
  assert.equal(monthGrid("tr", "2027-02-01", { trained: [], opened: [], today: "2026-12-19" }).days.length, 28);
});

test("which day a workout was: the title follows a day that moved, the number one that was renamed", () => {
  const titles = ["Lower body", "Upper body", "Mobility"];
  const at = (dayNumber, dayTitle) => T.dayOfWorkout({ dayNumber, dayTitle }, titles);
  assert.equal(at(2, "Upper body"), 1);
  assert.equal(at(1, "upper  BODY"), 1, "moved");
  assert.equal(at(3, "Stretching"), 2, "renamed");
  assert.equal(at(4, "Gone"), null);
  assert.equal(T.dayOfWorkout({ dayNumber: 2, dayTitle: "Push" }, ["Push", "Push"]), 1, "two days with one title");
  const log = [workout("2026-12-02", 2, "Upper body"), workout("2026-12-03", 1, "Upper body"), workout("2026-12-04", 1, "Lower body", { program: "other" })];
  assert.deepEqual(T.perDay(log, P, titles).map((d) => d.times), [0, 2, 0]);
});

test("often left out: untouched in 3 of the last 4 workouts of its day", () => {
  const ex = (name, over = {}) => ({ name, libraryId: null, optional: false, ...over });
  const did = (states) => Object.entries(states).map(([name, state]) => ({ key: name.toLowerCase(), name, done: 0, asked: 3, state }));
  const run = (rounds, exercises) =>
    T.oftenLeftOut(rounds.map((states) => workout("2026-12-01", 1, "Upper", { exercises: did(states) })), P, [{ title: "Upper", exercises }])
      .map((x) => [x.exercise.name, x.n, x.of]);
  const row = ex("Row");
  // Oldest first; only the newest four count.
  assert.deepEqual(run([{ Row: "done" }, { Row: "none" }, { Row: "skipped" }, { Row: "none" }, { Row: "done" }], [row]), [["Row", 3, 4]]);
  assert.deepEqual(run([{ Row: "none" }, { Row: "none" }, { Row: "done" }, { Row: "done" }, { Row: "none" }], [row]), [], "2 of the last 4");
  assert.deepEqual(run([{ Row: "none" }, { Row: "none" }, { Row: "none" }], [row]), [["Row", 3, 3]]);
  assert.deepEqual(run([{ Row: "none" }, { Row: "none" }], [row]), [], "too early to say");
  assert.deepEqual(run([{ Row: "part" }, { Row: "part" }, { Row: "part" }], [row]), [], "one set is not left out");
  assert.deepEqual(run([{ Row: "off" }, { Row: "none" }, { Row: "none" }, { Row: "off" }], [row]), [], "Alişan skipped it");
  assert.deepEqual(run([{ Row: "none" }, { Row: "none" }, { Row: "none" }], [ex("Row", { optional: true })]), []);
  assert.deepEqual(run([{ Row: "none" }, { Row: "none" }, { Row: "none" }], [ex("Press")]), [], "not in the program any more");
});

const LIB = "11111111-1111-4111-8111-111111111111";
const raw = (name, over = {}) => ({ name, sets: 3, reps: "10 reps", instructions: null, media_url: null, library_video_url: null, library_id: null, ...over });
const DAYS = viewDays([{ title: "A", exercises: [raw("Cat-Cow", { library_id: LIB }), raw("Row")] }], "en");
const adj = (name, over = {}) => ({ id: name, key: name.toLowerCase(), name, kind: "skip", replacement: null, message: null, createdAt: "2026-12-10T10:00:00Z", ...over });
const change = (name, to, over = {}) => adj(name, { kind: "change", replacement: { libraryId: null, name: to, videoUrl: null, instructions: null, sets: 2, reps: null }, ...over });
const report = (over = {}) => ({
  id: "r1", program: P, dayNumber: 1, dayTitle: "A", key: LIB, name: "Cat-Cow", level: "little", choice: null, words: null,
  at: Date.parse("2026-12-14T15:40:00Z"), day: "2026-12-14", fineAt: null, seenAt: null, answer: null, answeredAt: null, ...over,
});

test("the exercise a report is about, also after changes", () => {
  const find = (r, active = [], days = DAYS) => D.exerciseInProgram(D.reportedExercise(r), days, active, "en");
  assert.equal(find(report()).name, "Cat-Cow");
  assert.equal(find(report({ key: "row", name: "Row" })).dose, "3 × 10 reps");
  assert.equal(find(report({ key: "gone", name: "Gone" })), null);
  assert.equal(find(report(), [adj("Cat-Cow")]).off, true);
  const once = [change("Cat-Cow", "Bird Dog")];
  assert.deepEqual([find(report(), once).name, find(report(), once).was], ["Bird Dog", "Cat-Cow"]);
  // The change hurts too: the report on it finds its place, and a skip of it as well.
  const onChange = report({ key: "bird dog", name: "Bird Dog" });
  assert.equal(find(onChange, once).name, "Bird Dog");
  assert.equal(D.adjustmentOf(onChange, once), null);
  const twice = [...once, change("Bird Dog", "Dead Bug")];
  assert.equal(find(onChange, twice).name, "Dead Bug");
  assert.equal(find(report(), twice).name, "Dead Bug");
  assert.equal(D.adjustmentOf(onChange, twice).name, "Bird Dog");
});

test("how a report stands", () => {
  const state = (over, active = []) => D.reportState(report(over), active);
  assert.equal(state({}), null);
  assert.equal(state({ answer: "Rest." }), "answered");
  assert.equal(state({ answer: "Rest.", fineAt: 1 }), "fine");
  assert.equal(state({ fineAt: 1 }, [adj("Cat-Cow")]), "skipped");
  assert.equal(state({}, [change("Cat-Cow", "Bird Dog")]), "changed");
});

test("when it was, on Alişan's clock", () => {
  const at = (iso, lang = "en") => D.whenText(lang, Date.parse(iso), new Date("2026-12-19T12:00:00Z"), "Europe/Istanbul");
  assert.equal(at("2026-12-19T06:05:00Z"), "today 09:05");
  assert.equal(at("2026-12-18T21:30:00Z"), "today 00:30", "already Saturday in Istanbul");
  assert.equal(at("2026-12-18T15:40:00Z"), "yesterday 18:40");
  assert.equal(at("2026-12-14T15:40:00Z"), "Monday 18:40");
  assert.equal(at("2026-12-14T15:40:00Z", "tr"), "Pazartesi 18:40");
  assert.equal(at("2026-11-28T15:40:00Z"), "28 November 18:40");
  assert.equal(at("2025-11-28T15:40:00Z"), "28 November 2025 18:40");
  assert.equal(D.upperFirst("en", "today 18:40"), "Today 18:40");
});

test("the bell leads to the report", () => {
  assert.equal(notificationLink({ type: "pain_report", link: null, params: { report_id: LIB, client_id: LIB } }), `/admin/pain-reports?report=${LIB}`);
  assert.equal(notificationLink({ type: "pain_report", link: null, params: { report_id: "x" } }), "/admin/pain-reports");
  assert.equal(notificationLink({ type: "manual", link: "/x", params: null }), "/x");
});

// ---- The pages themselves ------------------------------------------------------

// Git may check the files out with Windows line endings.
const read = (file) => fs.readFileSync(path.join(__dirname, "../src", file), "utf8").replace(/\r\n/g, "\n");

test("every pain desk action asks who it is first, and checks the ids it gets", () => {
  const source = read("app/admin/pain-reports/actions.ts");
  const actions = [...source.matchAll(/export async function (\w+)\([\s\S]*?\n}\n/g)];
  assert.deepEqual(
    actions.map((m) => m[1]),
    ["markReportSeen", "answerReport", "skipExercise", "changeExercise", "putBackExercise", "saveAdjustmentMessage", "loadLibraryChoices"],
  );
  for (const [body, name] of actions) {
    assert.match(body, /\{\n {2}const (\{[^}]*\} = await requireStaff\(\)|ok = await checked\(input\));/, `${name} starts with the check`);
    if (name !== "loadLibraryChoices") assert.match(body, /isUuid\(|checked\(input\)/, name);
  }
  assert.match(source, /async function checked[^{]*\{\n {2}const \{ supabase \} = await requireStaff\(\);/);
  assert.doesNotMatch(source, /createAdminClient|console\./, "RLS stays in charge, and nothing about a report is logged");
});

test("a report is never marked seen while the page is only being drawn or fetched ahead", () => {
  assert.doesNotMatch(read("app/admin/pain-reports/page.tsx"), /markReportSeen|\.update\(/);
  assert.match(read("app/admin/pain-reports/report-detail.tsx"), /useEffect\(\(\) => \{\s*if \(!chosen && !matchMedia[^;]*return;[\s\S]{0,600}?if \(unseen\) void markReportSeen/);
});

test("the client's words are text, never HTML", () => {
  for (const file of ["report-detail.tsx", "report-list.tsx", "page.tsx"]) {
    assert.doesNotMatch(read(`app/admin/pain-reports/${file}`), /dangerouslySetInnerHTML|RichText/, file);
  }
});

test("the client page still leads to everything it could do", () => {
  const page = read("app/admin/clients/[id]/page.tsx");
  for (const part of ["<ClientPage", "<ProgramReviewsList", "<ClientNotes", 'manage={manage === "1"}', "reports: pain.map("]) assert.ok(page.includes(part), part);
  const month = read("app/admin/clients/[id]/client-month.tsx");
  for (const part of ["shelf.writeMonth", "admin.newProgram", "/edit`", "copyFrom: program.id", "<ShareButton", "startSaved(", "/view/${program.id}`", "client.allPain", "&report=", "skipExercise(", "putBackExercise(", "client.changedTo", "client.notRecording", "client.outlined", "monthText("]) {
    assert.ok(month.includes(part), part);
  }
  const account = read("app/admin/clients/[id]/client-account.tsx");
  for (const part of ["useReminder(", "<ResetPasswordSheet", "<NotificationSheet", "<DetailsSheet", "setNutritionEnabled(", "/nutrition`", "/view`", "nutrition.error"]) assert.ok(account.includes(part), part);
  assert.match(account, /account\.role === "client" && \(\s*<li>/, "a staff account gets no sign-in message");
  const details = read("app/admin/clients/[id]/details-sheet.tsx");
  for (const part of ["client-name", "client-email", "<UsernameField", "client-height", "<LanguageSelect", "<RoleSelect", "assignRole(", "deleteClient("]) assert.ok(details.includes(part), part);
  assert.match(details, /disabled=\{!ack \|\| deleting\}/, "deleting asks for a tick first");
  // Below 1024 px the same list opens from the button at the top.
  const frame = read("app/admin/clients/[id]/client-page.tsx");
  assert.equal(frame.match(/<AccountList /g).length, 2);
  assert.match(read("app/admin/clients/[id]/client-page.module.css"), /@media \(min-width: 1024px\) \{[\s\S]*\.openAccount \{\s*display: none;[\s\S]*\.account \{\s*display: block;/);
});

test("the month travels from the shelf to the editor on every way", () => {
  assert.match(read("app/admin/shelf/shelf-view.tsx"), /newProgramHref\(\w+\.id, month\)/);
  const chooser = read("app/admin/clients/[id]/programs/new/new-programme-chooser.tsx");
  // Only a second program of the latest month names that month itself.
  const second = "newProgramHref(clientId, latest.month, { copyFrom: latest.id, second: true })";
  assert.equal(chooser.split(second).length, 2);
  assert.doesNotMatch(chooser.replace(second, "").replaceAll("newProgramHref(clientId, month", "").replaceAll("catalogueHref(clientId, month", ""), /newProgramHref\(|catalogueHref\(|programs\/new\?/);
  assert.match(read("app/admin/programs/catalog-list.tsx"), /assignHref\(program\.id, clientId \?\? null, month\)/);
  assert.match(read("app/admin/programs/[id]/assign/page.tsx"), /initialMonth=\{month\}/);
});
