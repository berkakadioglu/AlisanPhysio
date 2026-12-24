/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// A signed-in client on the public site: which program and which unfinished
// workout, in which words, and that only their own rows are read.
process.env.NODE_ENV = "production";
require("./load-ts.cjs");
require.extensions[".css"] = (module, filename) => {
  const file = require("node:path").basename(filename, ".module.css");
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, name) => (typeof name === "string" ? `${file}__${name}` : undefined) }) };
};
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const React = require("react");
const { renderToString } = require("react-dom/server");

const SRC = path.join(__dirname, "../src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8").replace(/\r\n/g, "\n");
const S = require("../src/lib/site-program.ts");
const M = require("../src/lib/month-programs.ts");
const { pickHome } = require("../src/lib/program-home.ts");
const W = require("../src/lib/workout.ts");
const { MARKETING } = require("../src/lib/marketing-content.ts");

const NOW = Date.parse("2026-12-24T17:00:00Z");
const MIN = 60_000;
const days = (...titles) => titles.map((title) => ({ title }));
const program = (over = {}) => ({ id: "dec", monthStart: "2026-12-01", firstName: "Berka", days: { dec: days("Upper body", "Lower body", "HIIT"), nov: days("Upper body", "Monday") }, lastTrained: "2026-12-22", today: "2026-12-24", running: null, ...over });
const running = (over = {}) => ({ id: "w", program: "dec", dayNumber: 1, dayTitle: "Upper body", done: 12, total: 23, startedAt: NOW - 29 * MIN, changedAt: NOW - MIN, goesOn: true, ...over });
const say = (lang, over) => S.programWords(lang, program(over), NOW);

test("the program first: the words of the approved page, EN and TR", () => {
  assert.deepEqual(say("en"), { title: "Hi Berka, your December program is ready", line: "3 days, last trained on Tuesday", part: null, action: "Open", button: "Open my December program", yours: "Your December program", href: "/dashboard" });
  assert.deepEqual(say("tr"), { title: "Selam Berka, Aralık programın hazır", line: "3 gün, son antrenman salı", part: null, action: "Aç", button: "Aralık programımı aç", yours: "Aralık programın", href: "/dashboard" });
  const line = (lang, lastTrained) => say(lang, { lastTrained }).line;
  assert.deepEqual(["2026-12-24", "2026-12-23", "2026-12-18", "2026-12-17", null].map((d) => line("en", d)), ["3 days, trained today", "3 days, last trained yesterday", "3 days, last trained on Friday", "3 days", "3 days"]);
  assert.deepEqual(["2026-12-24", "2026-12-23", "2026-12-17"].map((d) => line("tr", d)), ["3 gün, bugün çalıştın", "3 gün, son antrenman dün", "3 gün"]);
  assert.equal(say("en", { firstName: null }).title, "Your December program is ready");
  assert.equal(say("en", { days: { dec: days("Full body") }, lastTrained: null }).line, "1 day");
});

test("an unfinished workout: how far, since when, and the button opens exactly that day", () => {
  const half = say("en", { running: running() });
  assert.deepEqual(half, { title: "Upper body, 12 of 23 done", line: "Started 29 min ago", part: 12 / 23, action: "Carry on", button: "Carry on with upper body", yours: "Your December program", href: "/dashboard/dec?day=1" });
  const tr = say("tr", { running: running() });
  assert.deepEqual([tr.title, tr.line, tr.action, tr.button], ["Upper body, 12/23 tamam", "29 dakika önce başladın", "Devam et", "Devam et: Upper body"]);
  assert.equal(say("en", { running: running({ startedAt: NOW - 20_000 }) }).line, "Started just now");
  assert.equal(say("en", { running: running({ startedAt: NOW - 135 * MIN }) }).line, "Started 2 h ago");
  // Alişan put another day in front meanwhile, or it is an older program's.
  assert.equal(say("en", { days: { dec: days("Mobility", "Upper body") }, running: running() }).href, "/dashboard/dec?day=2");
  assert.equal(say("en", { running: running({ program: "nov", dayNumber: 2, dayTitle: "Monday" }) }).button, "Carry on with Monday");
  assert.equal(say("en", { running: running({ program: "nov", dayNumber: 2, dayTitle: "Monday" }) }).href, "/dashboard/nov?day=2");
  assert.equal(say("en", { running: running({ dayNumber: 3, dayTitle: "HIIT" }) }).button, "Carry on with HIIT");
  assert.equal(say("en", { days: { dec: [] }, running: running({ dayNumber: 9 }) }).href, "/dashboard/dec", "that day is gone: the program");
});

test("the daily routine is no day to train on: not counted, never carried on with", () => {
  const withRoutine = { dec: [...days("Upper body", "Lower body"), { title: "Daily Yoga", daily: true }] };
  assert.match(say("en", { days: withRoutine }).line, /^2 days, last trained/);
  assert.equal(say("en", { days: { dec: [{ title: "Daily Yoga", daily: true }] }, lastTrained: null }).line, "");
  const left = running({ dayNumber: 3, dayTitle: "Daily Yoga" });
  assert.equal(S.runningNow([left], new Set(), withRoutine), null, "left unfinished before the day was the routine");
  assert.equal(S.runningNow([running()], new Set(), withRoutine).id, "w");
});

test("which one is unfinished: the later state of the same workout, the last touched of several, never a finished or forgotten one", () => {
  const pick = (known, finished = []) => S.runningNow(known, new Set(finished), program().days);
  const [server, phone] = [running({ done: 5, changedAt: 10 }), running({ done: 7, changedAt: 20 })];
  assert.equal(pick([server, phone]).done, 7, "this phone was offline");
  assert.equal(pick([phone, server]).done, 7);
  assert.equal(pick([server, running({ changedAt: 20, goesOn: false })]), null, "everything unticked here");
  assert.equal(pick([server], ["w"]), null, "finished here, the account does not know yet");
  assert.equal(pick([server, running({ id: "x", changedAt: 15, dayNumber: 2 })]).id, "x");
  assert.equal(pick([running({ program: "gone" })]), null);
  assert.equal(pick([null]), null);

  const asks = ["a", "b"].map((name) => W.exerciseAsk({ name, sets: 2, reps: "10", instructions: null }));
  const s = { ...W.workoutStep(W.newSession(asks), { type: "setAll", position: 0, done: true, now: NOW - MIN }, asks), id: "w" };
  const raw = W.serializeSession(s, "f", { title: "Upper body", asks });
  const from = (now) => S.runningFrom("dec", { dayNumber: 1, raw }, now);
  assert.deepEqual(from(NOW), running({ done: 1, total: 2, startedAt: NOW - MIN, changedAt: NOW - MIN }));
  assert.equal(from(NOW + 13 * 60 * MIN).goesOn, false, "left alone for 12 hours");
  assert.equal(S.runningFrom("dec", { dayNumber: 1, raw: "{" }, NOW), null);
});

test("the program it opens is the one the client's own page shows", () => {
  const p = (id, monthStart, createdAt, days = 1) => ({ id, monthStart, createdAt, title: id, notes: "x", days: Array(days).fill({ title: "A", picture: null }) });
  const all = [p("oct", "2026-10-01", "2026-10-01T06:00:00Z"), p("dec1", "2026-12-01", "2026-12-01T06:00:00Z"), p("dec2", "2026-12-01", "2026-12-20T06:00:00Z"), p("jan", "2027-01-01", "2026-12-21T06:00:00Z")];
  for (const list of [all, all.slice(0, 1), all.slice(3), all.slice(0, 2), [all[0], all[3]], []]) {
    for (const today of ["2026-12-24", "2026-11-03", "2027-01-02"]) assert.equal(M.programToOpen(list, today)?.id ?? null, pickHome(list, `${today.slice(0, 7)}-01`).home?.id ?? null, `${list.map((x) => x.id)} on ${today}`);
  }
  assert.equal(M.programToOpen([p("empty", "2026-12-01", "2026-12-01T06:00:00Z", 0)], "2026-12-24"), null, "nothing to train with: no strip");
});

// ---------------------------------------------------------------------------
// The server's side

const ME = "4f1c2b3a-1111-4222-8333-444455556666";
let viewer, tables, calls;
const db = {
  from(table) {
    const call = { table, filters: {}, methods: [] };
    calls.push(call);
    const answer = () => (tables[table]?.error ? { data: null, error: tables[table].error } : { data: tables[table] ?? [], error: null });
    const q = new Proxy({}, { get: (_, name) => (name === "then" ? (resolve) => resolve(answer()) : name === "maybeSingle" ? async () => ({ data: answer().data?.[0] ?? null, error: null }) : (...args) => (call.methods.push(name), name === "eq" && (call.filters[args[0]] = args[1]), q)) });
    return q;
  },
};
const load = Module._load;
Module._load = function (request, parent, main) {
  if (request === "@/lib/viewer") return { getViewer: async () => viewer };
  if (request === "@/lib/supabase/server") return { createClient: async () => db };
  if (request === "next/link") return { __esModule: true, default: ({ prefetch, ...rest }) => (void prefetch, React.createElement("a", rest)) };
  if (request === "server-only") return {};
  if (request === "next/image") return { __esModule: true, default: () => null };
  return load.call(this, request, parent, main);
};
const { getSiteViewer } = require("../src/lib/site-viewer.ts");
const row = (id, month) => ({ id, month_start_date: month, created_at: `${month}T06:00:00Z`, program_days: [{ id: `${id}-1`, title: "Upper body", order_index: 0 }, { id: `${id}-2`, title: "Empty", order_index: 1 }], exercises: [{ id: "e", name: "Press", sets: 3, reps: "10", media_url: null, order_index: 0, day_id: `${id}-1`, exercise_library: null }] });

test("a visitor costs no query; a client's rows are asked for by their id only; what waits is counted for staff only", async () => {
  [viewer, tables, calls] = [null, {}, []];
  assert.deepEqual(await getSiteViewer("en"), { kind: "visitor" });
  assert.deepEqual(calls, []);

  viewer = { userId: ME, role: "client", language: "en" };
  tables = { profiles: [{ full_name: "Berka Kadıoğlu", timezone: "Europe/Istanbul" }], programs: [row("dec", "2026-12-01")], workouts: [{ local_date: "2026-12-22" }], running_workouts: [] };
  const client = await getSiteViewer("en");
  assert.deepEqual([client.kind, client.id, client.initials, client.forget, client.own.program.id, client.own.program.firstName, client.own.program.days], ["client", ME, "BK", ["dec"], "dec", "Berka", { dec: [{ title: "Upper body" }] }]);
  assert.deepEqual(calls.map((c) => [c.table, c.filters.client_id ?? c.filters.id]), [["profiles", ME], ["programs", ME], ["workouts", ME], ["running_workouts", ME]]);
  for (const call of calls) for (const write of ["insert", "update", "upsert", "delete"]) assert.equal(call.methods.includes(write), false);

  // An older database, or no answer: the page is there all the same.
  tables = { ...tables, workouts: { error: { code: "PGRST205" } }, running_workouts: { error: { code: "PGRST205" } } };
  const older = await getSiteViewer("en");
  assert.deepEqual([older.own.program.lastTrained, older.own.program.running, older.forget], [null, null, []]);
  tables = { profiles: tables.profiles, programs: [] };
  assert.equal((await getSiteViewer("en")).own, null);

  viewer = { userId: ME, role: "admin", language: "en" };
  calls = [];
  tables = { profiles: [{ id: ME, full_name: "Berka Kadıoğlu", timezone: "Europe/Istanbul", created_at: "2026-12-01T06:00:00Z" }], programs: [], pain_reports: [], fms_bookings: [] };
  const staff = await getSiteViewer("en");
  assert.deepEqual([staff.kind, staff.initials, staff.firstName, staff.ownProgram], ["staff", "BK", "Berka", false]);
  assert.deepEqual([staff.waiting.pain, staff.waiting.calls], [0, 0]);
  assert.deepEqual(calls.map((c) => c.table).sort(), ["fms_bookings", "pain_reports", "profiles", "profiles", "programs", "programs"]);
  assert.deepEqual(calls.filter((c) => c.table === "programs" && c.filters.client_id).map((c) => c.filters.client_id), [ME], "their own program is asked for by their own id");
  for (const call of calls) for (const write of ["insert", "update", "upsert", "delete"]) assert.equal(call.methods.includes(write), false);
  // Not counted this time: the page is there all the same, and says nothing about it.
  tables = { ...tables, programs: { error: { code: "57014" } } };
  assert.equal((await getSiteViewer("en")).waiting, null);
});

test("programs to write: the shelf's own month and the shelf's own number", async () => {
  const { countToWrite } = require("../src/lib/shelf-data.ts");
  const { buildShelf, openMonth } = require("../src/lib/shelf.ts");
  const people = ["a", "b", "c", "new", "gone"].map((id) => ({ id, created_at: id === "new" ? "2026-12-10T06:00:00Z" : "2026-05-01T06:00:00Z" }));
  const p = (client_id, month, exercises = 4) => ({ id: `${client_id}-${month}`, client_id, month_start_date: month, created_at: `${month}T06:00:00Z`, exercises: [{ count: exercises }] });
  const written = [p("a", "2026-12-01"), p("a", "2027-01-01"), p("b", "2026-11-01"), p("c", "2026-12-01"), p("c", "2027-01-01", 0)];
  tables = { profiles: people, programs: written };
  const at = (day) => countToWrite(db, "Europe/Istanbul", new Date(`${day}T10:00:00Z`));
  assert.deepEqual(await at("2026-12-24"), { month: "2027-01-01", count: 2 }, "b and the new one; c's January is begun, and on the shelf that is not \"to write\" any more");
  assert.deepEqual(await at("2026-12-12"), { month: "2026-12-01", count: 2 }, "before the 20th: this month");
  tables = { profiles: people, programs: [...written, p("b", "2027-01-01"), p("c", "2027-01-01"), p("new", "2027-01-01")] };
  assert.equal((await at("2026-12-24")).month, "2026-12-01", "January is written: the shelf opens on December again");
  // The same answer as the shelf with everything it reads.
  const shelfPeople = people.map((x) => ({ id: x.id, name: x.id, role: "client", createdOn: x.created_at.slice(0, 10) }));
  const programs = written.map((x) => ({ id: x.id, clientId: x.client_id, monthStart: x.month_start_date, createdAt: x.created_at, days: x.exercises[0].count ? 3 : 0 }));
  const month = openMonth({ people: shelfPeople, programs, today: "2026-12-24", asked: null });
  assert.equal(buildShelf({ people: shelfPeople, programs, pictures: new Map(), month, today: "2026-12-24" }).todo.length, 2);
});

test("what the strip says to staff: every number leads to its page, a zero is left out", () => {
  const { waitingItems, waitingLine } = require("../src/lib/site-staff.ts");
  const waiting = { month: "2027-01-01", toWrite: 6, pain: 1, calls: 3 };
  assert.deepEqual(waitingItems("en", waiting), [
    { n: 6, words: "to write for January", href: "/admin" },
    { n: 1, words: "new pain report", href: "/admin/pain-reports" },
    { n: 3, words: "upcoming calls", href: "/admin/fms" },
  ]);
  assert.deepEqual(waitingItems("tr", { ...waiting, pain: 0 }).map((i) => `${i.n} ${i.words}`), ["6 Ocak programı yazılacak", "3 yaklaşan görüşme"]);
  assert.equal(waitingLine("en", waiting), "6 to write for January, 1 new pain report");
  assert.equal(waitingLine("en", { ...waiting, toWrite: 0, pain: 0, calls: 0 }), "Nothing is waiting");
  assert.equal(waitingLine("tr", null), "Giriş yaptın", "not counted: nothing is claimed");
});

test("the page for a client: strip, own button, no price in the hero, no booking bar; a visitor's page is as it was", () => {
  const HomePage = require("../src/components/home/home-page.tsx").default;
  const html = (viewer, lang = "en") => renderToString(React.createElement(HomePage, { lang, viewer })).replace(/<!-- -->/g, "");
  const hero = (out) => /<section id="hero"[\s\S]*?<\/section>\s*<\/div>|<section id="hero"[\s\S]*?id="month"/.exec(out)[0];
  const price = `${MARKETING.pricing.plans[0].price.en.currency} ${MARKETING.pricing.plans[0].price.en.amount}`;
  const own = (lang, over) => ({ lang, client: ME, program: program(over), words: say(lang, over) });
  const client = { kind: "client", id: ME, initials: "BK", forget: [], own: own("en") };

  const out = html(client);
  assert.ok(out.indexOf("Hi Berka, your December program is ready") < out.indexOf('id="hero"'), "the strip is above the hero");
  assert.match(hero(out), /href="\/dashboard"[^>]*><span>Open my December program/);
  assert.equal(hero(out).includes(price) || hero(out).includes('href="#book"'), false);
  assert.match(out, /id="closing-heading"[^>]*>Your December program<[\s\S]*Open my December program/);
  assert.equal(out.includes("data-twa-call"), false);
  assert.match(out, /id="plans"[\s\S]*id="book"/, "the other sections stay");
  assert.match(html({ ...client, own: own("tr", { running: running() }) }, "tr"), /Devam et: Upper body/);

  const none = html({ ...client, own: null });
  assert.equal(none.includes("data-twa-strip"), false);
  assert.match(hero(none), /href="\/dashboard"[^>]*>Open my program/);

  const visitor = html({ kind: "visitor" });
  assert.ok(hero(visitor).includes(price) && hero(visitor).includes('href="#book"') && visitor.includes("data-twa-call"));
  assert.doesNotMatch(visitor, /data-twa-strip|data-twa-staff-strip/);

  const staff = { kind: "staff", initials: "A", firstName: "Alişan", waiting: { month: "2027-01-01", toWrite: 6, pain: 0, calls: 1 }, ownProgram: true };
  const theirs = html(staff);
  assert.ok(theirs.indexOf("data-twa-staff-strip") < theirs.indexOf('id="hero"'), "in the place of a client's strip");
  assert.match(theirs, /Hi Alişan<\/b><span>What waits for you today<\/span>[\s\S]*<b>6<\/b> <span>to write for January<\/span>[\s\S]*<b>1<\/b> <span>upcoming call<\/span>/);
  assert.doesNotMatch(theirs, /pain reports/);
  assert.match(hero(theirs), /href="\/admin"[^>]*>Open the staff area<\/a><a href="\/dashboard"[^>]*>My own program</);
  assert.match(theirs, /id="closing-heading"[^>]*>Hi Alişan<[\s\S]*Open the staff area/);
  assert.equal(theirs.includes("data-twa-call"), false);
  assert.match(theirs, /id="plans"[\s\S]*id="book"/, "the rest is what visitors see");
  assert.ok(/id="plans"[\s\S]*/.exec(theirs)[0].includes(price));
  assert.match(html({ ...staff, waiting: { ...staff.waiting, toWrite: 0, calls: 0 } }), /Hi Alişan<\/b><span>Nothing is waiting</);
  assert.doesNotMatch(html({ ...staff, ownProgram: false, waiting: null }), /My own program|What waits|Nothing is waiting/);
  assert.match(html({ kind: "visitor" }), new RegExp(`then ${price} a month, if you continue`));
});

test("visitors do not pay for it: the sign-in form, the phone's records and signing out are loaded when they are needed", () => {
  const nav = read("components/marketing-navbar.tsx");
  assert.match(nav, /const loadPanel = \(\) => import\("@\/components\/site\/sign-in-panel"\);/);
  assert.doesNotMatch(nav, /import (?!type)[^;]*sign-in/);
  assert.match(read("components/site/phone-menu.tsx"), /dynamic\(\(\) => import\("@\/components\/workout\/sign-out-form"\), \{ ssr: false \}\)/);
  const hook = read("components/site/use-site-program.ts");
  assert.match(hook, /import\("@\/components\/workout\/words-on-phone"\)/);
  assert.doesNotMatch(hook, /^import (?!type)[^;]*(lib|workout)\//m, "neither the workout's rules nor all the site's words");
  assert.match(read("components/site/sign-in-panel.tsx"), /<SignInForm lang=\{lang\} \/>/, "today's form, unchanged");
  // The public pages stay made for every request: nothing of a client is kept for the next visitor.
  for (const file of ["page.tsx", "layout.tsx", "fms/page.tsx", "privacy/page.tsx", "assessment/page.tsx"]) assert.doesNotMatch(read(`app/(marketing)/${file}`), /export const (revalidate|dynamic)|"use cache"|unstable_cache/, file);
  assert.doesNotMatch(read("lib/site-viewer.ts"), /unstable_cache|"use cache"|createAdminClient/);
});
