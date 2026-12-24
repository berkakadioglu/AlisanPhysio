/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// POST /dashboard/records: whose rows it writes, what it answers, and the
// phone's sender on top of it.
require("./load-ts.cjs");
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { randomUUID } = require("node:crypto");

const ME = "4f1c2b3a-1111-4222-8333-444455556666";
const PROGRAM = "9a8b7c6d-aaaa-4bbb-8ccc-ddddeeeeffff";
const NOW = Date.now();
const today = new Date(NOW).toISOString().slice(0, 10);

let user, calls, refuse, known;
const client = {
  auth: { getUser: async () => ({ data: { user } }) },
  from(table) {
    const call = { table, filters: {} };
    calls.push(call);
    const done = { then: (resolve) => {
        const error = refuse(call) ?? null;
        resolve({ error, data: error || !call.selects ? null : known.has(call.filters.id) ? [{ id: call.filters.id }] : [] });
      }, eq: (k, v) => ((call.filters[k] = v), done), select: () => ((call.selects = true), done) };
    return {
      insert: (row) => ((call.does = "insert"), (call.row = row), done),
      upsert: (row, options) => ((call.does = "upsert"), (call.row = row), (call.on = options.onConflict), done),
      update: (row) => ((call.does = "update"), (call.row = row), done),
      delete: () => ((call.does = "delete"), done),
    };
  },
};
const load = Module._load;
Module._load = function (request, parent, main) {
  if (request === "@/lib/supabase/server") return { createClient: async () => client };
  return load.call(this, request, parent, main);
};
const { POST } = require("../src/app/dashboard/records/route.ts");
Module._load = load;

beforeEach(() => {
  user = { id: ME };
  calls = [];
  refuse = () => null;
  known = new Set();
});
const send = async (body, type = "application/json") => {
  const response = await POST(new Request("http://localhost/dashboard/records", { method: "POST", headers: { "Content-Type": type }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control") };
};
const entry = () => ({ id: randomUUID(), dayNumber: 1, dayTitle: "Upper", startedAt: NOW - 600_000, finishedAt: NOW, seconds: 600, done: 1, total: 1, leftOut: [], exercises: [{ key: "press", name: "Press", done: 3, asked: 3, state: "done" }] });
const workout = (e = entry()) => ({ kind: "workout", id: e.id, program: PROGRAM, day: today, entry: e });
const report = (over = {}) => ({ id: randomUUID(), program: PROGRAM, dayNumber: 1, dayTitle: "Upper", key: "press", name: "Press", level: "lot", choice: null, words: null, at: NOW, day: today, ...over });
const pain = (r = report()) => ({ kind: "pain", id: r.id, report: r });
const quiet = async (run) => {
  const error = console.error;
  const written = [];
  console.error = (...args) => written.push(args.join(" "));
  try {
    await run();
  } finally {
    console.error = error;
  }
  return written;
};

test("every row carries the signed-in client's id, whatever the phone says", async () => {
  const [w, p] = [workout(), pain({ ...report(), client_id: "someone", seenAt: 1, answer: "ok" })];
  const items = [w, p, { kind: "open", id: `${PROGRAM}:${today}`, program: PROGRAM, day: today }, { kind: "fine", id: randomUUID(), at: NOW }, { kind: "gone", id: randomUUID() }];
  const answer = await send({ client: ME, items });
  assert.equal(answer.status, 200);
  assert.equal(answer.cache, "private, no-store");
  assert.deepEqual(answer.body.arrived, items.map((i) => `${i.kind}:${i.id}`));
  assert.deepEqual(calls.map((c) => [c.table, c.does]), [["workouts", "insert"], ["pain_reports", "update"], ["pain_reports", "insert"], ["program_opens", "insert"], ["pain_reports", "update"], ["pain_reports", "delete"]]);
  for (const call of calls) assert.equal(call.does === "insert" ? call.row.client_id : call.filters.client_id, ME);
  for (const call of calls.slice(1, 3)) assert.equal("seen_at" in call.row || "answer" in call.row, false);
});

test("a day of the daily routine: one row per day, by the client's own calendar; without the table it waits", async () => {
  const check = (over = {}) => ({ day: today, program: PROGRAM, done: ["press", "row"], total: 7, all: false, at: NOW, ...over });
  const item = (over) => ({ kind: "daily", id: check(over).day, check: check(over) });
  const { body } = await send({ client: ME, items: [item()] });
  assert.deepEqual(body.arrived, [`daily:${today}`]);
  assert.deepEqual([calls[0].table, calls[0].does, calls[0].on], ["daily_checks", "upsert", "client_id,local_date"]);
  assert.deepEqual(calls[0].row, { client_id: ME, local_date: today, program_id: PROGRAM, done: ["press", "row"], total: 7, all_done: false, changed_at: new Date(NOW).toISOString() });

  // The database passes an older change over without an error: for the phone it arrived.
  assert.deepEqual((await send({ client: ME, items: [item({ at: NOW - 60_000 })] })).body.arrived, [`daily:${today}`]);
  // Broken ones never reach the table, and are not sent again.
  calls = [];
  const broken = [{ all: true, done: [] }, { total: 0 }, { total: 201 }, { done: [1] }, { done: Array(201).fill("x") }, { program: "x" }, { at: NOW + 3 * 86_400_000 }, { at: NOW - 5 * 86_400_000 }];
  for (const over of broken) assert.deepEqual((await send({ client: ME, items: [item(over)] })).body.arrived, [`daily:${today}`], JSON.stringify(over).slice(0, 40));
  assert.deepEqual(calls, []);

  refuse = () => ({ code: "PGRST205" });
  assert.deepEqual((await send({ client: ME, items: [item()] })).body.arrived, [], "before 0028 it waits on the phone");
  refuse = () => ({ code: "42501" });
  assert.deepEqual(await quiet(async () => assert.deepEqual((await send({ client: ME, items: [item()] })).body.arrived, [`daily:${today}`])), ["[records] refused daily 42501"]);
});

test("a repeat changes nothing; a report that is there already is changed", async () => {
  const p = pain(report({ level: "stopped" }));
  known.add(p.id);
  // Its program may be gone meanwhile: a new row would be refused, the change is not.
  refuse = (call) => (call.does !== "insert" ? null : { code: call.table === "workouts" ? "23505" : "42501" });
  const answer = await send({ client: ME, items: [workout(), p] });
  assert.equal(answer.body.arrived.length, 2);
  const change = calls.at(-1);
  assert.equal(change.does, "update");
  assert.deepEqual(change.filters, { id: p.id, client_id: ME });
  assert.equal(change.row.level, "stopped");
  assert.equal("client_id" in change.row || "reported_at" in change.row, false);
});

test("signed out, somebody else's list, the wrong shape: nothing is written", async () => {
  user = null;
  assert.equal((await send({ client: ME, items: [workout()] })).status, 401);
  user = { id: randomUUID() };
  assert.equal((await send({ client: ME, items: [workout()] })).status, 409);
  user = { id: ME };
  assert.equal((await send({ client: ME, items: [workout()] }, "text/plain")).status, 415);
  assert.equal((await send("{")).status, 400);
  for (const body of ["null", "[]", { client: ME }, { client: "x", items: [] }]) assert.equal((await send(body)).status, 400);
  assert.equal((await send(`{"client":"${ME}","items":["${"x".repeat(1_600_000)}"]}`)).status, 413);
  assert.deepEqual(calls, []);
});

test("what can work later stays on the phone; what never will is taken off it; the log holds no health data", async () => {
  refuse = (call) => ({ code: call.table === "workouts" ? "PGRST205" : "42501" });
  const [w, p] = [workout(), pain(report({ words: "Right shoulder" }))];
  let answer;
  const written = await quiet(async () => {
    answer = await send({ client: ME, items: [w, p, { kind: "pain", id: "x" }, 5] });
  });
  assert.deepEqual(answer.body.arrived, [`pain:${p.id}`, "pain:x"]);
  assert.equal(written.length, 1);
  assert.doesNotMatch(written.join(), /Press|shoulder/);
  refuse = () => ({ code: "57014" });
  await quiet(async () => assert.deepEqual((await send({ client: ME, items: [w] })).body.arrived, []));
});

// ---------------------------------------------------------------------------
// The phone

test("the sender: waits without a connection, sends later, once, and only its own client's list", async () => {
  const store = new Map();
  const saved = { window: globalThis.window, fetch: globalThis.fetch };
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } }, setTimeout, clearTimeout };
  const sent = [];
  let online = false;
  globalThis.fetch = async (url, init) => {
    if (!online) throw new TypeError("offline");
    sent.push({ url, ...JSON.parse(init.body), redirect: init.redirect });
    return POST(new Request("http://localhost/dashboard/records", { method: "POST", headers: init.headers, body: init.body }));
  };
  try {
    const { record, sendRecords } = require("../src/components/workout/outbox.ts");
    const { readOutbox, forgetWorkouts, writeWorkoutLog, writeStoredWorkout, removeLegacyWorkouts } = require("../src/components/workout/workout-storage.ts");
    const { newSession } = require("../src/lib/workout.ts");
    const [w, p] = [workout(), pain()];
    record(ME, w);
    record(ME, p);
    await sendRecords(ME);
    assert.equal(readOutbox(ME).length, 2, "kept while offline");
    assert.deepEqual(calls, []);

    online = true;
    record(ME, { ...p, report: { ...p.report, level: "stopped" } });
    await sendRecords(ME);
    assert.deepEqual(readOutbox(ME), []);
    assert.equal(sent.every((s) => s.client === ME && s.redirect === "manual" && s.url === "/dashboard/records"), true);
    assert.deepEqual(calls.map((c) => [c.table, c.does]), [["workouts", "insert"], ["pain_reports", "update"], ["pain_reports", "insert"]]);
    assert.equal(calls[2].row.level, "stopped");
    await sendRecords(ME);
    assert.equal(sent.length, 1, "nothing waits: nothing is sent");

    // Somebody else signed in on this phone: the list stays for its own client.
    user = { id: randomUUID() };
    record(ME, workout());
    await sendRecords(ME);
    assert.equal(readOutbox(ME).length, 1);

    // Signing out: the workouts go, what waits and other programs stay.
    const asks = [{ key: "press", name: "Press", sets: 3 }];
    const running = newSession([{ ...asks[0], minSets: 3 }]);
    writeWorkoutLog(PROGRAM, [w.entry]);
    writeStoredWorkout(PROGRAM, 1, running, "f");
    writeWorkoutLog("other", [w.entry]);
    assert.equal(store.size, 4);
    forgetWorkouts([PROGRAM]);
    assert.deepEqual([...store.keys()].filter((k) => k.includes(PROGRAM)), []);
    assert.equal(store.size, 2);
    writeStoredWorkout(PROGRAM, 1, running, "f");
    assert.equal(store.size, 2, "the page on its way out writes nothing back");
    removeLegacyWorkouts(PROGRAM);
    writeStoredWorkout(PROGRAM, 1, running, "f");
    assert.equal(store.size, 3, "signed in again");
  } finally {
    Object.assign(globalThis, saved);
  }
});
