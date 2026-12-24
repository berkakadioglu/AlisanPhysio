/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// A month can have more than one program (0026): the newest one written is the
// month's, everywhere. And how a save into a taken month never loses anything.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const M = require("../src/lib/month-programs.ts");
const { pickHome, buildChat } = require("../src/lib/program-home.ts");
const shelf = require("../src/lib/shelf.ts");
const { t } = require("../src/lib/i18n.ts");

const SRC = path.join(__dirname, "../src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8").replace(/\r\n/g, "\n");
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TZ = "Europe/Istanbul";

const p = (id, monthStart, createdAt, days = 3) => ({ id, monthStart, createdAt, days });
const A = p("a", "2026-12-01", "2026-12-01T06:12:00+00:00");
const B = p("b", "2026-12-01", "2026-12-10T09:00:00.12+00:00");
const C = p("c", "2026-12-01", "2026-12-23T14:50:00.123456+00:00");
const NOV = p("nov", "2026-11-01", "2026-12-30T10:00:00+00:00");
const JAN = p("jan", "2027-01-01", "2026-11-05T10:00:00+00:00");
const id = (x) => x?.id ?? null;

// ---- The rule ------------------------------------------------------------------

test("the newest one written is the month's program, in whatever order the rows come", () => {
  for (const list of [[A, B], [B, A], [NOV, B, JAN, A]]) assert.equal(id(M.programOfMonth(list, "2026-12-01")), "b");
  assert.equal(id(M.programOfMonth([C, A, B], "2026-12-01")), "c", "three");
  assert.equal(id(M.programOfMonth([A], "2026-12-01")), "a");
  assert.equal(M.programOfMonth([NOV, JAN], "2026-12-01"), null);
  // Deleting the newer one: the older one is December again, and says so.
  assert.equal(M.replacedOn([A, B, C], A, TZ), "2026-12-10");
  assert.equal(M.replacedOn([A, C], A, TZ), "2026-12-23");
  assert.equal(M.replacedOn([A], A, TZ), null);
});

test("one without exercises never stands in for one that has them", () => {
  const empty = { ...C, days: 0 };
  assert.equal(id(M.programOfMonth([A, B, empty], "2026-12-01")), "b");
  assert.equal(M.replacedOn([A, B, empty], B, TZ), null);
  assert.equal(M.replacedOn([A, B, empty], empty, TZ), null);
  assert.equal(id(M.programInUse([A, empty], "2026-12-23")), "a");
  // Nothing to choose from: still the newest.
  const bare = [{ ...A, days: [] }, { ...B, days: [] }];
  assert.equal(id(M.programOfMonth(bare, "2026-12-01")), "b");
  assert.equal(M.replacedOn(bare, bare[0], TZ), "2026-12-10");
});

test("in use: this month's, else the newest before it; a second November written later stays November", () => {
  const nov2 = p("nov2", "2026-11-01", "2026-12-31T10:00:00+00:00");
  assert.equal(id(M.programInUse([NOV, nov2, A, B, JAN], "2026-12-23")), "b");
  assert.equal(id(M.programInUse([NOV, nov2, JAN], "2026-12-23")), "nov2");
  assert.equal(M.programInUse([JAN], "2026-12-31"), null);
  assert.equal(id(M.programInUse([A, B, JAN], "2027-01-01")), "jan", "the month's end");
  assert.deepEqual([JAN, C, NOV, A, B].sort(M.inOrder).map(id), ["nov", "a", "b", "c", "jan"]);
});

test("until when: the day the newer one was written, where the client lives", () => {
  const late = p("late", "2026-12-01", "2026-12-23T22:30:00+00:00");
  assert.equal(M.replacedOn([A, late], A, "Europe/Istanbul"), "2026-12-24");
  assert.equal(M.replacedOn([A, late], A, "America/Toronto"), "2026-12-23");
  const newYear = p("ny", "2026-12-01", "2026-12-31T22:30:00+00:00");
  assert.equal(M.programName("en", "2026-12-01", M.replacedOn([A, newYear], A, "Europe/Istanbul")), "December, until 1 Jan");
  assert.equal(M.programName("en", "2026-12-01", M.replacedOn([A, newYear], A, "America/Toronto")), "December, until 31 Dec");
});

test("the words, with the right ending for every Turkish month", () => {
  assert.equal(M.programName("en", "2026-12-01", "2026-12-23"), "December, until 23 Dec");
  assert.equal(M.programName("tr", "2026-12-01", "2026-12-23"), "Aralık, 23 Aralık'a kadar");
  assert.equal(M.programName("en", "2026-12-01", null), "December");
  assert.equal(M.programName("en", "2025-12-01", "2025-12-09", "2026"), "December 2025, until 9 Dec");
  const to = ["Ocak'a", "Şubat'a", "Mart'a", "Nisan'a", "Mayıs'a", "Haziran'a", "Temmuz'a", "Ağustos'a", "Eylül'e", "Ekim'e", "Kasım'a", "Aralık'a"];
  to.forEach((word, i) => assert.equal(M.untilText("tr", `2026-${String(i + 1).padStart(2, "0")}-05`), `5 ${word} kadar`));
});

// ---- Everywhere it is used -------------------------------------------------------

const summary = (x, over = {}) => ({ id: x.id, monthStart: x.monthStart, createdAt: x.createdAt, title: "", notes: "Note.", days: [{ title: "Upper", picture: null }], ...over });

test("the client's home, what comes next and what was before", () => {
  const all = [JAN, { ...JAN, id: "jan2", createdAt: "2026-12-22T10:00:00Z" }, B, NOV, A, C].map((x) => summary(x));
  const pick = pickHome(all, "2026-12-01");
  assert.equal(pick.home.id, "c");
  assert.equal(pick.next.id, "jan2", "January's newest");
  assert.deepEqual(pick.earlier.map(id), ["b", "a", "nov"], "the ones it took over from, then the months before");
  assert.equal(pick.missingMonth, null);
  assert.equal(pickHome(all.filter((x) => x.id !== "c"), "2026-12-01").home.id, "b", "deleted: the older one again");
  // An empty newer one changes nothing for the client.
  const withEmpty = pickHome([summary(A), summary(B, { days: [], notes: null })], "2026-12-01");
  assert.equal(withEmpty.home.id, "a");
  assert.deepEqual(withEmpty.earlier, []);
  // In January without a January program the home is December's newest.
  const waiting = pickHome([summary(A), summary(B), summary(NOV)], "2027-01-01");
  assert.equal(waiting.home.id, "b");
  assert.equal(waiting.missingMonth, "2027-01-01");
  assert.deepEqual(waiting.earlier.map(id), ["a", "nov"]);
});

const chat = (over) => {
  const programs = [summary(A), summary(C)];
  const pick = pickHome(programs, "2026-12-01");
  const program = over.program ?? pick.home;
  return buildChat({ lang: "en", base: "/dashboard", program, pick, before: M.programsBefore(programs, program), messages: [], review: null, readOnly: false, now: new Date("2026-12-23T18:00:00Z"), timeZone: TZ, ...over });
};
const report = (over) => ({ id: "r", program: "a", dayNumber: 1, dayTitle: "Upper", key: "x", name: "Cat-Cow", level: "little", choice: null, words: null, at: Date.parse("2026-12-20T10:00:00Z"), day: "2026-12-20", fineAt: null, seenAt: null, answer: "Rest it.", answeredAt: Date.parse("2026-12-23T16:00:00Z"), ...over });

test("the chat of a second program: its note stands where it was written, and a late answer still arrives", () => {
  const message = { id: "m", title: "Gym closed", body: null, read: true, createdAt: "2026-12-12T08:00:00Z" };
  const items = chat({ messages: [message], pain: [report({})] });
  assert.deepEqual(items.map((i) => (i.kind === "day" ? i.label : i.key)), ["12 December", "message-m", "Today", "note", "answer-r"]);
  // Answered while the old one was still in use: it stays there, like the report itself.
  assert.deepEqual(chat({ pain: [report({ answeredAt: Date.parse("2026-12-21T10:00:00Z") })] }).map((i) => i.key), ["day-0", "note"]);
  const old = chat({ program: summary(A), pain: [report({})] });
  assert.deepEqual(old.filter((i) => i.kind !== "day").map((i) => i.key), ["note", "pain-r", "answer-r"]);
  // The only program of a month: the note first, as always.
  assert.equal(chat({ before: [], messages: [message] })[1].key, "note");
});

test("one review per month, about the newest program unless an older one was reviewed", () => {
  const none = new Set();
  assert.equal(M.reviewProgram([A, B, NOV], "2026-12-01", none).id, "b");
  assert.equal(M.reviewProgram([A, B, NOV], "2026-12-01", new Set(["a"])).id, "a");
  assert.equal(M.reviewProgram([A, B], "2026-12-01", new Set(["a", "b"])).id, "b");
  assert.equal(M.reviewProgram([NOV], "2026-12-01", none), null);
  const line = chat({ review: "sent", reviewed: "a" }).at(-1);
  assert.equal(line.action.href, "/dashboard/review?program=a", "to the review that was sent");
  assert.equal(chat({ review: "due" }).at(-1).action.href, "/dashboard/review?program=c");
});

test("the shelf: one cover per client, with the month's program", () => {
  const people = [{ id: "x", name: "Ada", role: "client", createdOn: "2026-01-01" }];
  const own = [C, A, NOV, { ...B, days: 5 }].map((x) => ({ ...x, clientId: "x" }));
  const build = (month, programs = own) => shelf.buildShelf({ people, programs, pictures: new Map(), month, today: "2026-12-23" });
  assert.deepEqual(build("2026-12-01").ready.map((c) => c.programId), ["c"]);
  assert.deepEqual(build("2027-01-01").todo.map((c) => c.before), [{ month: "2026-12-01", days: 3 }]);
  assert.equal(build("2027-01-01", own.filter((x) => x.id !== "c")).todo[0].before.days, 5);
  assert.deepEqual(shelf.newestPrograms(own).map(id), ["c"]);
  assert.equal(shelf.newProgramHref("x", "2026-12-01", { copyFrom: "a", second: true }), "/admin/clients/x/programs/new?copyFrom=a&month=2026-12&second=1");
  assert.match(read("lib/shelf-data.ts"), /\.order\("month_start_date"\)\s*\.order\("created_at"\)/);
  assert.match(read("lib/shelf-data.ts"), /new Set\(programs\.filter/, "nobody is counted twice");
});

/** A small PostgREST stand-in with programs, their days and exercises; every answer takes a moment. */
function database({ programs = [], days = [], exercises = [], others = {}, unique = false, broken = null } = {}) {
  const state = { programs: structuredClone(programs), program_days: structuredClone(days), exercises: structuredClone(exercises), ...structuredClone(others) };
  const calls = [];
  let made = 0;
  let clock = Date.parse("2026-12-23T15:00:00Z");
  const from = (table) => {
    const q = { filters: [], op: "select", one: false };
    const run = async () => {
      await new Promise((resolve) => setImmediate(resolve));
      if (broken?.(table, q)) return { data: null, error: { code: "57014" } };
      const rows = (state[table] ?? []).filter((row) => q.filters.every((f) => f(row)));
      if (q.op === "delete") state[table] = state[table].filter((row) => !rows.includes(row));
      const out = table === "programs" ? rows.map((r) => ({ ...r, exercises: [{ count: state.exercises.filter((e) => e.program_id === r.id).length }] })) : rows;
      return { data: q.one ? (out[0] ?? null) : structuredClone(out), error: null };
    };
    const b = {
      select: () => b, order: () => b, returns: () => b, limit: () => b, range: () => b,
      delete: () => ((q.op = "delete"), b),
      eq: (key, value) => (q.filters.push((row) => row[key] === value), b),
      in: (key, values) => (q.filters.push((row) => values.includes(row[key])), b),
      is: (key, value) => (q.filters.push((row) => (row[key] ?? null) === value), b),
      maybeSingle: () => ((q.one = true), run()),
      then: (ok, no) => run().then(ok, no),
    };
    return b;
  };
  return {
    state,
    calls,
    from,
    async rpc(name, args) {
      calls.push({ name, ...args });
      await new Promise((resolve) => setImmediate(resolve));
      const same = state.programs.find((x) => x.client_id === args.p_client_id && x.month_start_date === args.p_month_start_date && x.id !== args.p_id);
      if (unique && same) return { data: null, error: { code: "23505", message: "duplicate key" } };
      let row = state.programs.find((x) => x.id === args.p_id);
      if (args.p_id && !row) return { data: null, error: { code: "P0002", message: "program_not_found" } };
      if (row && row.client_id !== args.p_client_id) return { data: null, error: { code: "23514", message: "program_ownership_immutable" } };
      if (!row) state.programs.push((row = { id: uuid(900 + ++made), kind: args.p_kind, client_id: args.p_client_id, created_at: new Date((clock += 1000)).toISOString() }));
      Object.assign(row, { title: args.p_title, notes: args.p_notes || null, month_start_date: args.p_month_start_date });
      state.program_days = state.program_days.filter((d) => d.program_id !== row.id);
      state.exercises = state.exercises.filter((e) => e.program_id !== row.id);
      args.p_days.forEach((d, i) => {
        const dayId = uuid(5000 + state.program_days.length + ++made * 10);
        state.program_days.push({ id: dayId, program_id: row.id, title: d.title || null, order_index: i, source_template_label: d.source_template_label ?? null, source_template_id: d.source_template_id ?? null });
        d.exercises.forEach((e, k) => state.exercises.push({ name: e.name, sets: e.sets, reps: e.reps, instructions: e.instructions, media_url: e.media_url, library_id: e.library_id, program_id: row.id, day_id: dayId, order_index: k }));
      });
      return { data: row.id, error: null };
    },
  };
}

const DENIZ = uuid(1), ADA = uuid(2), DEC = uuid(12), DEC2 = uuid(13), NOVEMBER = uuid(11), ADAS = uuid(21);
const row = (rowId, client, month, created, over = {}) => ({ id: rowId, kind: "client", client_id: client, title: "Old title", notes: "Old note", month_start_date: month, created_at: created, share_enabled: false, share_token: null, ...over });
const day = (program, n, title, over = {}) => ({ id: uuid(n), program_id: program, title, order_index: n % 10, source_template_label: null, source_template_id: null, ...over });
const ex = (program, dayId, name, n, over = {}) => ({ name, sets: 3, reps: "10", instructions: "**Slow**", media_url: null, library_id: null, program_id: program, day_id: uuid(dayId), order_index: n, ...over });
const SEED = {
  programs: [row(DEC, DENIZ, "2026-12-01", "2026-12-01T06:00:00Z", { share_enabled: true, share_token: "t" }), row(NOVEMBER, DENIZ, "2026-11-01", "2026-11-01T06:00:00Z"), row(ADAS, ADA, "2026-12-01", "2026-12-02T06:00:00Z")],
  days: [day(DEC, 100, "Upper", { source_template_label: "Upper day", source_template_id: uuid(70) }), day(DEC, 101, "Lower"), day(NOVEMBER, 110, "Upper"), day(ADAS, 210, "Ada")],
  exercises: [ex(DEC, 100, "Press", 0, { library_id: uuid(80) }), ex(DEC, 100, "Row", 1, { sets: null, reps: null, instructions: null }), ex(DEC, 101, "Squat", 0, { media_url: "https://youtu.be/abcdefghijk" }), ex(NOVEMBER, 110, "Press", 0), ex(ADAS, 210, "Plank", 0)],
};

test("the address of a month opens its newest program", async () => {
  const { resolveClientAddress } = require("../src/lib/client-address-server.ts");
  const viewer = { userId: DENIZ, role: "client", language: "en" };
  const seed = { ...SEED, programs: [...SEED.programs, row(DEC2, DENIZ, "2026-12-01", "2026-12-23T06:00:00Z")], exercises: [...SEED.exercises, ex(DEC2, 120, "Press", 0)], others: { profiles: [{ id: DENIZ, role: "client", username: "deniz", full_name: "Deniz", timezone: TZ }] } };
  const at = async (now, data = seed) => (await resolveClientAddress(database(data), viewer, { username: "deniz", month: { monthStart: "2026-12-01", lang: "en" } }, new Date(now))).path;
  assert.equal(await at("2026-12-23T12:00:00Z"), "/dashboard", "this month is the home");
  assert.equal(await at("2027-01-05T12:00:00Z"), `/dashboard/${DEC2}`);
  assert.equal(await at("2027-01-05T12:00:00Z", { ...seed, programs: SEED.programs }), `/dashboard/${DEC}`, "deleted: the older one");
});

test("a report about the older December leads to the program the client trains with now", async () => {
  const { placeOf } = require("../src/lib/pain-desk-data.ts");
  const now = new Date();
  const month = `${now.toISOString().slice(0, 7)}-01`;
  const first = row(DEC, DENIZ, month, `${month}T00:00:00Z`);
  const second = row(DEC2, DENIZ, month, new Date(now.getTime() - 1000).toISOString());
  // The nested rows of one program come with it.
  const nest = (r, names) => ({ ...r, program_days: [{ id: uuid(100), title: "Upper", order_index: 0 }], nested: names.map((name, i) => ({ id: uuid(300 + i), name, sets: 3, reps: "10", instructions: null, media_url: null, library_id: null, order_index: i, day_id: uuid(100), exercise_library: null })) });
  const load = (programs) => {
    const db = database({ programs, exercises: programs.flatMap((x) => x.nested.map((e) => ({ ...e, program_id: x.id }))) });
    const plain = db.from;
    db.from = (table) => {
      if (table !== "programs") return plain(table);
      const q = plain(table);
      const one = q.maybeSingle;
      q.maybeSingle = async () => { const { data, error } = await one(); return { data: data && { ...data, exercises: data.nested }, error }; };
      return q;
    };
    return db;
  };
  const about = (name) => ({ clientId: DENIZ, program: DEC, key: name.toLowerCase(), name });
  const both = [nest(first, ["Press", "Old only"]), nest(second, ["Press"])];
  assert.equal((await placeOf(load(both), about("Press"), "en", "UTC")).programId, DEC2);
  assert.equal(await placeOf(load(both), about("Old only"), "en", "UTC"), null, "never into the program that is over");
  assert.equal((await placeOf(load([both[0]]), about("Old only"), "en", "UTC")).programId, DEC);
});

// ---- Saving ------------------------------------------------------------------------

test("where a save goes", () => {
  const to = (over) => M.saveTarget({ id: null, month: "2026-12-01", programs: [A, B], over: null, ...over });
  assert.deepEqual(to({ programs: [] }), { id: null }, "a free month, as always");
  assert.deepEqual(to({ id: "nov", programs: [] }), { id: "nov" }, "moving to a free month");
  assert.deepEqual(to({ id: "b" }), { id: "b" }, "in place");
  assert.deepEqual(to({ id: "a" }), { id: "a" }, "in place, also the older one");
  assert.deepEqual(to({}), { ask: "b" });
  assert.deepEqual(to({ id: "nov" }), { ask: "b" });
  assert.deepEqual(to({ over: { how: "second", programId: "b" } }), { id: null });
  assert.deepEqual(to({ id: "nov", over: { how: "second", programId: "b" } }), { id: null }, "November is left alone");
  assert.deepEqual(to({ id: "nov", over: { how: "replace", programId: "b" } }), { id: "b" });
  // An answer about another program than the one that is there now, or of another client or month.
  for (const how of ["second", "replace"]) for (const other of ["a", "nov", "someone-elses"]) assert.deepEqual(to({ over: { how, programId: other } }), { ask: "b" });
  assert.deepEqual(to({ programs: [], over: { how: "replace", programId: "b" } }), { gone: true });
  assert.deepEqual(to({ programs: [], over: { how: "second", programId: "b" } }), { id: null }, "nothing to stand beside");
});

let db = null;
let lang = "en";
const refreshed = [];
const original = Module._load;
Module._load = function (request, parent, main) {
  if (request === "@/lib/admin-auth") return { requireStaff: async () => ({ supabase: db }), requireAdmin: async () => ({ supabase: db }) };
  if (request === "@/lib/i18n-server") return { getLang: async () => lang };
  if (request === "@/lib/supabase/admin") return { createAdminClient: () => { throw new Error("service role must not be used"); } };
  if (request === "next/cache") return { revalidatePath: (...args) => refreshed.push(args[0]) };
  return original.call(this, request, parent, main);
};
const actions = require("../src/app/admin/actions.ts");
Module._load = original;

const EDITED = [{ title: "New day", sourceTemplateLabel: null, sourceTemplateId: null, exercises: [{ name: "Lunge", sets: 4, reps: "8", instructions: null, media_url: null, library_id: null }] }];
const save = (over = {}) => actions.saveProgram({ kind: "client", clientId: DENIZ, title: "December 2026", monthStartDate: "2026-12-01", notes: "", days: EDITED, ...over });
const picture = (program) => {
  // Without the ids of the rows: a save makes them anew.
  const strip = (r) => Object.fromEntries(Object.entries({ ...r, day: db.state.program_days.find((d) => d.id === r.day_id)?.order_index }).filter(([key]) => !["id", "program_id", "day_id"].includes(key)));
  return { head: structuredClone(db.state.programs.find((x) => x.id === program)), days: db.state.program_days.filter((d) => d.program_id === program).map(strip), exercises: db.state.exercises.filter((e) => e.program_id === program).map(strip) };
};
const inDecember = () => db.state.programs.filter((x) => x.client_id === DENIZ && x.month_start_date === "2026-12-01").map((x) => x.id);

test("a taken month is never written into without an answer; the answer is about that very program", async () => {
  db = database(SEED);
  for (const over of [{}, { id: NOVEMBER }, { over: { how: "replace", programId: ADAS } }, { over: { how: "replace", programId: NOVEMBER } }, { over: { how: "second", programId: ADAS } }]) {
    const res = await save(over);
    assert.deepEqual(res, { ok: false, error: "December already has a program.", month: { id: DEC, month: "2026-12-01", shared: true } }, JSON.stringify(over));
  }
  assert.equal(db.calls.length, 0, "nothing was written");
  // A free month saves as today, without a question.
  const free = await save({ monthStartDate: "2027-02-01" });
  assert.equal(free.ok, true);
  assert.equal(db.calls[0].p_id, null);
});

test("add: a second program; the old one and the one he started from stay as they were", async () => {
  db = database(SEED);
  const [old, november] = [picture(DEC), picture(NOVEMBER)];
  refreshed.length = 0;
  const res = await save({ id: NOVEMBER, over: { how: "second", programId: DEC } });
  assert.equal(res.ok, true);
  assert.equal(res.replaced, undefined);
  assert.deepEqual(inDecember(), [DEC, res.programId]);
  assert.deepEqual(picture(DEC), old);
  assert.deepEqual(picture(NOVEMBER), november);
  assert.ok(refreshed.includes("/dashboard") && refreshed.includes(`/admin/clients/${DENIZ}`));
});

test("a second tap with the same answer asks again instead of making another one", async () => {
  db = database(SEED);
  const tap = () => save({ over: { how: "second", programId: DEC } });
  const first = await tap();
  const again = await tap();
  assert.equal(first.ok, true);
  assert.equal(again.ok, false);
  assert.equal(again.month.id, first.programId);
  assert.equal(inDecember().length, 2);
});

test("two taps at the very same moment leave one new program, in a taken and in a free month", async () => {
  for (const [over, month, already] of [[{ over: { how: "second", programId: DEC } }, "2026-12-01", 1], [{ monthStartDate: "2027-01-01" }, "2027-01-01", 0]]) {
    db = database(SEED);
    const both = await Promise.all([save(over), save(over)]);
    const left = db.state.programs.filter((x) => x.client_id === DENIZ && x.month_start_date === month);
    assert.equal(left.length, already + 1, month);
    assert.deepEqual(both.map((r) => r.ok).sort(), [false, true]);
    const kept = both.find((r) => r.ok).programId;
    assert.ok(left.some((x) => x.id === kept));
    assert.equal(both.find((r) => !r.ok).month.id, kept);
  }
});

test("replace: only that program is written, and Undo brings back exactly what it was", async () => {
  db = database(SEED);
  const [old, november] = [picture(DEC), picture(NOVEMBER)];
  const res = await save({ id: NOVEMBER, over: { how: "replace", programId: DEC } });
  assert.equal(res.ok, true);
  assert.equal(res.programId, DEC);
  assert.deepEqual(inDecember(), [DEC]);
  assert.deepEqual(picture(DEC).days.map((d) => d.title), ["New day"]);
  assert.equal(picture(DEC).head.share_token, "t", "its private link goes on");
  assert.deepEqual(picture(NOVEMBER), november);
  // The version travels to the browser and back as plain data.
  const undone = await actions.restoreProgram({ programId: DEC, clientId: DENIZ, version: JSON.parse(JSON.stringify(res.replaced)) });
  assert.deepEqual(undone, { ok: true });
  assert.deepEqual(picture(DEC), old, "title, notes, days, exercises and where the days came from");
});

test("Undo of another client's program, a deleted one or nonsense changes nothing", async () => {
  db = database(SEED);
  const version = { title: "x", notes: null, days: [] };
  for (const input of [{ programId: ADAS, clientId: DENIZ, version }, { programId: uuid(99), clientId: DENIZ, version }, { programId: "x", clientId: DENIZ, version }, { programId: DEC, clientId: DENIZ, version: null }]) {
    assert.deepEqual(await actions.restoreProgram(input), { ok: false, error: t("en", "ed.over.undoFailed") });
  }
  assert.equal(db.calls.length, 0);
});

test("an old version that can't be read is not overwritten", async () => {
  for (const broken of [(table) => table === "program_days", (table) => table === "exercises", (table, q) => table === "programs" && q.one]) {
    db = database({ ...SEED, broken });
    const res = await save({ over: { how: "replace", programId: DEC } });
    assert.deepEqual(res, { ok: false, error: t("en", "err.programOldUnread") });
    assert.equal(db.calls.length, 0);
  }
  db = database({ ...SEED, broken: (table) => table === "programs" });
  assert.deepEqual(await save(), { ok: false, error: t("en", "err.programSave") }, "nor is a month that can't be looked at");
  assert.equal(db.calls.length, 0);
});

test("deleted meanwhile: a clear sentence for Replace, and the next Save is a plain one", async () => {
  db = database({ ...SEED, programs: SEED.programs.filter((x) => x.id !== DEC) });
  const res = await save({ over: { how: "replace", programId: DEC } });
  assert.deepEqual([res.ok, res.month], [false, null]);
  assert.match(res.error, /December program was deleted/);
  assert.equal((await save()).ok, true);
});

test("before 0026: a second one ends in a sentence, everything else is as it was", async () => {
  db = database({ ...SEED, unique: true });
  const before = structuredClone(db.state);
  for (const l of ["en", "tr"]) {
    lang = l;
    const res = await save({ over: { how: "second", programId: DEC } });
    assert.deepEqual(res, { ok: false, error: t(l, "err.secondProgramNotYet") });
  }
  lang = "en";
  assert.deepEqual(db.state, before);
  assert.equal((await save({ over: { how: "replace", programId: DEC } })).ok, true);
  assert.equal((await save({ id: DEC })).ok, true, "in place");
  assert.equal((await save({ monthStartDate: "2027-01-01" })).ok, true, "a free month");
});

test("one review per month on the server too", async () => {
  const month = "2026-12-01";
  const load = Module._load;
  Module._load = function (request, parent, main) {
    if (request === "@/lib/supabase/server") return { createClient: async () => ({ ...db, auth: { getUser: async () => ({ data: { user: { id: DENIZ } } }) } }) };
    if (request === "@/lib/i18n-server") return { getLang: async () => "en" };
    if (request === "next/cache") return { revalidatePath() {} };
    if (request === "next/navigation") return { redirect() {} };
    // As if it were the month's last week, on any day the test runs.
    if (request === "@/lib/month") return { ...load.call(this, request, parent, main), isReviewDue: () => true };
    return load.call(this, request, parent, main);
  };
  const { submitReview } = require("../src/app/dashboard/review/actions.ts");
  Module._load = load;
  const programs = [row(DEC, DENIZ, month, `${month}T06:00:00Z`), row(DEC2, DENIZ, month, `${month}T07:00:00Z`), row(NOVEMBER, DENIZ, "2020-11-01", "2020-11-01T06:00:00Z")];
  const send = async (reviewed) => {
    const written = [];
    const base = database({ programs, exercises: [ex(DEC, 100, "Press", 0), ex(DEC2, 120, "Press", 0)], others: { profiles: [{ id: DENIZ, timezone: TZ }], program_reviews: reviewed.map((program_id, i) => ({ id: `r${i}`, client_id: DENIZ, program_id })), notifications: [] } });
    const from = base.from;
    db = { ...base, from: (table) => Object.assign(from(table), { insert: async (values) => (written.push([table, values.program_id]), { error: null }), update: () => from("notifications") }) };
    return { res: await submitReview({ programId: DEC2, daysAttended: "", programsDone: [], hardExercises: [], note: "Good" }), written };
  };
  assert.deepEqual(await send([]), { res: { ok: true }, written: [["program_reviews", DEC2]] });
  assert.deepEqual((await send([NOVEMBER])).res, { ok: true }, "another month's review is another review");
  for (const reviewed of [[DEC], [DEC2]]) assert.deepEqual(await send(reviewed), { res: { ok: false, error: t("en", "err.reviewAlreadySubmitted") }, written: [] });
  assert.match(read("app/dashboard/review/page.tsx"), /reviewProgram\(all, /);
});

// ---- The pages -----------------------------------------------------------------------

test("no page finds a month's program by itself any more", () => {
  const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));
  for (const file of files(SRC)) {
    const text = fs.readFileSync(file, "utf8");
    if (/month-programs(-data)?\.ts$/.test(file)) continue;
    assert.ok(!/\.find(Last)?\(\(\w+\) => \w+\.(monthStart|month_start_date) (===|<=)/.test(text), file);
    assert.ok(!/\.eq\("month_start_date"/.test(text), file);
  }
});

test("the client page: opens on the program in use, says what is to be written, and Edit first", () => {
  const page = read("app/admin/clients/[id]/page.tsx");
  assert.match(page, /const today = localToday\(now, client\.timezone\);\s*const home = programInUse\(programs, today\);/, "the client's today");
  assert.match(page, /writing: \{ month: writing, written: programOfMonth\(programs, writing\) !== null \}/);
  assert.match(page, /username: until \? null : username/, "the address leads to the newest one, so only that one is sent with it");
  const month = read("app/admin/clients/[id]/client-month.tsx");
  assert.ok(month.indexOf('"client.edit"') < month.indexOf('"client.copyTo"'));
  assert.match(month, /programs\.find\(\(p\) => p\.id === home\) \?\? programs\.at\(-1\)/);
  assert.match(month, /data-twa-main=\{writing\.written \? undefined : true\}/, "solid only while something is to be written");
  assert.match(month, /\{p\.until && <small data-twa-until>\{untilText\(lang, p\.until\)\}<\/small>\}/, "a second program of a month has its own tab");
  assert.match(month, /program\.id === home && leftOut\.length > 0/);
});

test("the editor asks before a taken month, and lets go of nothing", () => {
  const editor = read("app/admin/program-editor.tsx");
  assert.match(editor, /if \(taken && !answer\) \{\s*askAbout\(taken, refresh\);\s*return ASKED;/);
  assert.match(editor, /savingNow\.current \|\| firstSaveLock/, "a double tap is one save");
  assert.match(editor, /!updateOpen && !asking\) void onSave\(\)/, "not while the question stands");
  assert.match(read("app/admin/share-dialog.tsx"), /if \(error === ""\) onClose\(\);/);
  assert.match(read("app/admin/clients/[id]/programs/[programId]/edit/page.tsx"), /key=\{`\$\{programId\}:\$\{back \?\? ""\}`\}/);
  // Next answers the same popstate after us on a page that was loaded whole.
  assert.match(read("app/admin/editor/use-dirty.ts"), /release\(\);[\s\S]{0,400}?await new Promise\(\(resolve\) => window\.setTimeout\(resolve, 0\)\);\s*setArmEpoch/);
});

test("the new words: both languages, no em dashes", () => {
  const source = read("lib/i18n.ts");
  const keys = [...new Set([...source.matchAll(/^ {2}"((?:ed\.over|np\.(?:second|copyBody|editBody|continueBody)|program\.until|home\.thisWas|client\.edit|err\.(?:programGone|programOldUnread|secondProgramNotYet))[^"]*)"/gm)].map((m) => m[1]))];
  assert.ok(keys.length >= 22, String(keys.length));
  for (const key of keys) for (const l of ["en", "tr"]) {
    assert.notEqual(t(l, key), key, `${l} ${key}`);
    assert.doesNotMatch(t(l, key), /[—–]/, `${l} ${key}`);
  }
});

test("0026 only drops the index, can run twice, and says how to check it", () => {
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/migrations/0026_second_program.sql"), "utf8").replace(/\r/g, "");
  const code = sql.split("\n").filter((l) => l.trim() && !l.startsWith("--")).join("\n");
  assert.equal(code, "begin;\ndrop index if exists public.programs_client_month_uidx;\ncommit;");
  assert.match(sql, /-- Verification/);
});
