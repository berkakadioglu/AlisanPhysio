/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The copy of an unfinished workout on the account (migration 0027): what the
// phone sends, what the route does with it, and two phones on one account. The
// table here behaves like the migration's triggers (checked against a real
// Postgres in _design/v3/db-check/check-0027.mjs).
require("./load-ts.cjs");
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { randomUUID } = require("node:crypto");
const W = require("../src/lib/workout.ts");
const K = require("../src/lib/workout-keep.ts");
const R = require("../src/lib/records.ts");
const O = require("../src/lib/outbox.ts");

const ME = "4f1c2b3a-1111-4222-8333-444455556666";
const PROGRAM = "9a8b7c6d-aaaa-4bbb-8ccc-ddddeeeeffff";
const NOW = Date.now();
const EXERCISES = ["Press", "Row", "Curl"].map((name) => ({ name, sets: 3, reps: "8-12", instructions: null }));
const DAY = { title: "Upper body", print: W.dayFingerprint(EXERCISES.map((e) => e.name)), asks: EXERCISES.map(W.exerciseAsk) };
const rawOf = (s) => W.serializeSession(s, DAY.print, DAY);
const step = (s, ...actions) => actions.reduce((next, a, k) => W.workoutStep(next, { now: NOW + k, ...a }, DAY.asks), s);
const begin = (id = randomUUID()) => ({ ...step(W.newSession(DAY.asks), { type: "tick", position: 0 }), id });
/** `upTo`: the last version the phone knows; `sent`: what it sent since. */
const item = (s, upTo = 0, sent = []) => ({ ...R.runningItem(PROGRAM, { dayNumber: 1, raw: rawOf(s) }, upTo), known: { upTo, sent } });

// --- the server: rows, and the two things the database looks after ----------

let user, db, calls, fail;
const running = {
  select: (id) => db.running.get(id) ?? null,
  upsert(row) {
    if (db.workouts.has(row.id)) return [];
    const old = db.running.get(row.id);
    if (old && row.changed_at < old.changed_at) return [];
    db.running.set(row.id, JSON.parse(JSON.stringify(row)));
    return [{ id: row.id }];
  },
  delete({ id }, before) {
    const old = db.running.get(id);
    if (old && old.changed_at <= before) db.running.delete(id);
  },
};
const client = {
  auth: { getUser: async () => ({ data: { user } }) },
  from(table) {
    const call = { table, filters: {}, does: "select" };
    calls.push(call);
    const run = (single) => {
      const error = fail(call);
      if (error) return { data: null, error };
      if (table === "workouts") {
        if (db.workouts.has(call.row.id)) return { data: null, error: { code: "23505" } };
        db.workouts.set(call.row.id, call.row);
        db.running.delete(call.row.id);
        return { data: null, error: null };
      }
      if (table !== "running_workouts") return { data: [], error: null };
      assert.equal(call.row?.client_id ?? call.filters.client_id, ME, "every query names the client");
      if (call.does === "upsert") return { data: running.upsert(call.row), error: null };
      if (call.does === "delete") return { data: null, error: (running.delete(call.filters, call.before), null) };
      return { data: single ? running.select(call.filters.id) : [], error: null };
    };
    const q = {
      select: () => q,
      insert: (row) => ((call.does = "insert"), (call.row = row), q),
      upsert: (row, options) => (assert.equal(options.onConflict, "id"), (call.does = "upsert"), (call.row = row), q),
      update: (row) => ((call.does = "update"), (call.row = row), q),
      delete: () => ((call.does = "delete"), q),
      eq: (k, v) => ((call.filters[k] = v), q),
      lte: (k, v) => (assert.equal(k, "changed_at"), (call.before = v), q),
      maybeSingle: async () => run(true),
      then: (resolve) => resolve(run(false)),
    };
    return q;
  },
};
const load = Module._load;
Module._load = function (request, parent, main) {
  return request === "@/lib/supabase/server" ? { createClient: async () => client } : load.call(this, request, parent, main);
};
const { POST } = require("../src/app/dashboard/records/route.ts");
Module._load = load;

beforeEach(() => {
  user = { id: ME };
  db = { running: new Map(), workouts: new Map() };
  calls = [];
  fail = () => null;
});
const send = async (...items) => {
  const response = await POST(new Request("http://localhost/dashboard/records", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client: ME, items }) }));
  assert.equal(response.status, 200);
  return response.json();
};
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
const workoutOf = (s) => {
  const entry = W.finishEntry(s, DAY.asks, { id: s.id, dayNumber: 1, dayTitle: DAY.title }, s.lastTickAt + 1000);
  return R.workoutItem(PROGRAM, entry);
};

// --- what the phone sends -----------------------------------------------------

test("a copy is the workout as the phone keeps it, with its own id and the moment of its last change", () => {
  const s = begin();
  const copy = R.runningItem(PROGRAM, { dayNumber: 1, raw: rawOf(s) }, 5);
  assert.deepEqual([copy.kind, copy.id, copy.program, copy.dayNumber, copy.at, copy.known], ["running", s.id, PROGRAM, 1, s.changedAt, { upTo: 5, sent: [] }]);
  assert.deepEqual(copy.state, JSON.parse(rawOf(s)));
  assert.deepEqual(R.recordFrom(JSON.parse(JSON.stringify(copy))), copy, "and the server reads it as such");
  assert.equal(item(step(s, { type: "undo", position: 0, now: NOW + 9 })).state, null, "everything unticked: the copy goes");
  assert.notEqual(item({ ...step(W.newSession(DAY.asks), { type: "stopwatch" }), id: randomUUID() }).state, null, "the stopwatch alone is kept");
  assert.equal(R.runningItem(PROGRAM, { dayNumber: 1, raw: rawOf(W.newSession(DAY.asks)) }), null, "only looked at");
  assert.equal(R.runningItem(PROGRAM, { dayNumber: 1, raw: "{" }), null);
});

test("the server checks a copy field by field, and lets nothing else in", () => {
  const good = JSON.parse(JSON.stringify(item(begin())));
  assert.equal("note" in R.recordFrom({ ...good, state: { ...good.state, note: "x" } }).state, false);
  assert.ok(R.recordFrom({ ...good, state: null }));
  const bad = {
    id: "x", program: "x", dayNumber: 0, at: -1, known: { upTo: -1, sent: [] }, state: [],
  };
  for (const [key, value] of Object.entries(bad)) assert.equal(R.recordFrom({ ...good, [key]: value }), null, key);
  for (const state of [{}, 5, { ...good.state, id: randomUUID() }, { ...good.state, changedAt: 1 }, { ...good.state, ticks: ["1"] }, { ...good.state, day: { ...good.state.day, title: "x".repeat(70_000) } }])
    assert.equal(R.recordFrom({ ...good, state }), null, JSON.stringify(state).slice(0, 60));
  for (const known of [undefined, {}, { upTo: 0, sent: Array(101).fill(1) }, { upTo: 0, sent: ["1"] }]) assert.equal(R.recordFrom({ ...good, known }), null);
  assert.equal(R.isFuture(R.recordFrom(good), NOW - 3 * 86_400_000), true);
});

test("the waiting list: the newest state replaces a waiting one, a finished workout takes its copy along, copies go last", () => {
  const s = begin();
  const more = step(s, { type: "tick", position: 0, now: NOW + 5 });
  let list = O.addToOutbox([], item(s, 1));
  list = O.addToOutbox(list, item(more, 2));
  assert.equal(list.length, 1);
  assert.deepEqual([list[0].at, list[0].known], [more.changedAt, { upTo: 2, sent: [s.changedAt] }], "the replaced one may have reached the account");
  assert.deepEqual(R.knownBy(list[0], s.changedAt), { upTo: s.changedAt, sent: [more.changedAt] }, "what is confirmed needs no list");
  const open = { kind: "open", id: `${PROGRAM}:2026-12-24`, program: PROGRAM, day: "2026-12-24" };
  list = O.addToOutbox(list, open);
  assert.deepEqual(O.nextBatch(list).map((i) => i.kind), ["open", "running"]);
  assert.deepEqual(O.nextBatch(list, (i) => i.kind === "running").map((i) => i.kind), ["open"]);
  const done = O.addToOutbox(list, workoutOf(more));
  assert.deepEqual(done.map((i) => i.kind), ["open", "workout"]);
  assert.deepEqual(O.addToOutbox(done, item(more)), done, "a late copy does not come back");
  assert.equal(O.addToOutbox(done, item(begin())).length, 3, "another workout's does");
  assert.deepEqual(O.parseOutbox(O.serializeOutbox(list)), list, "a reload keeps it");
  const many = Array.from({ length: 30 }, (_, k) => ({ ...open, id: `${PROGRAM}:${k}` }));
  assert.equal(O.nextBatch([item(s), ...many]).some((i) => i.kind === "running"), false);
});

// --- the route ------------------------------------------------------------------

test("the account takes a copy and says so; an older one, or one of a finished workout, changes nothing and is told", async () => {
  const s = begin();
  const more = step(s, { type: "tick", position: 1, now: NOW + 5 });
  assert.deepEqual(await send(item(more)), { arrived: [`running:${s.id}`], copies: { [s.id]: { is: "saved" } } });
  assert.equal(db.running.get(s.id).client_id, ME);
  const late = await send(item(s));
  assert.equal(late.copies[s.id].is, "other", "a late one is not written, and not called saved");
  assert.deepEqual(late.arrived, []);
  assert.equal(late.copies[s.id].copy.changedAt, more.changedAt);
  assert.deepEqual(db.running.get(s.id).state.ticks, [1, 1, 0]);

  const answer = await send(workoutOf(more), item(step(more, { type: "tick", position: 2, now: NOW + 9 }), more.changedAt));
  assert.deepEqual(answer, { arrived: [`workout:${s.id}`, `running:${s.id}`], copies: { [s.id]: { is: "finished" } } });
  assert.equal(db.running.size, 0);
});

test("another phone's work is handed over, not written over; what this phone may have sent itself is", async () => {
  const s = begin();
  const [here, there] = [step(s, { type: "tick", position: 0, now: NOW + 50 }), step(s, { type: "tick", position: 1, now: NOW + 40 })];
  await send(item(there));
  const answer = await send(item(here, s.changedAt));
  assert.equal(answer.copies[s.id].is, "other", "also when this phone's change is the later one");
  assert.deepEqual(JSON.parse(answer.copies[s.id].copy.raw).ticks, [1, 1, 0]);
  assert.equal((await send(item(here, there.changedAt))).copies[s.id].is, "saved", "this phone knows what it does");
  // Two changes of the same moment, on two phones.
  const twin = { ...step(s, { type: "tick", position: 2, now: NOW + 50 }) };
  assert.equal((await send(item(twin, s.changedAt, [here.changedAt]))).copies[s.id].is, "other");
  assert.equal((await send(item({ ...here, at: 2 }))).copies[s.id].is, "saved", "the same again, another exercise on the screen");
  assert.equal(db.running.get(s.id).state.at, 2);
});

test("everything unticked removes the copy, but never a later one it has not seen", async () => {
  const s = begin();
  const none = step(s, { type: "undo", position: 0, now: NOW + 20 });
  const theirs = step(s, { type: "tick", position: 1, now: NOW + 10 });
  await send(item(theirs));
  assert.equal((await send(item(none, s.changedAt))).copies[s.id].is, "other");
  assert.equal(db.running.size, 1);
  assert.equal((await send(item(none, s.changedAt, [theirs.changedAt]))).copies[s.id].is, "saved");
  assert.equal(db.running.size, 0);
  assert.equal((await send(item(step(none, { type: "tick", position: 0, now: NOW + 30 })))).copies[s.id].is, "saved", "a new tick keeps it again");
});

test("before 0027: the phone is told, does not wait for it, and nothing else is held up", async () => {
  fail = (call) => (call.table === "running_workouts" ? { code: "PGRST205" } : null);
  const s = begin();
  const other = begin();
  const written = await quiet(async () => {
    const answer = await send(item(s), workoutOf(other));
    assert.deepEqual(answer, { arrived: [`running:${s.id}`, `workout:${other.id}`], copies: { [s.id]: { is: "none" } } });
  });
  assert.deepEqual(written, [], "a missing table is no error");
  for (const code of ["42501", "23514", "23503"]) {
    fail = () => ({ code });
    await quiet(async () => assert.equal((await send(item(s))).copies[s.id].is, "none", code));
  }
  fail = () => ({ code: "57014" });
  await quiet(async () => assert.deepEqual(await send(item(s)), { arrived: [], copies: {} }, "a moment without an answer: it waits"));
  fail = () => null;
  assert.deepEqual(await send({ ...item(s), state: 5 }), { arrived: [`running:${s.id}`], copies: { [s.id]: { is: "none" } } }, "a broken one is not called saved");
});

// --- the sender, and two phones on one account ------------------------------------

/** One phone: its own storage and its own copy of the sending code. */
function phone() {
  const store = new Map();
  const file = require.resolve("../src/components/workout/outbox.ts");
  delete require.cache[file];
  const outbox = require(file);
  delete require.cache[file];
  const self = { store, online: true, sent: 0, outbox, lose: false };
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
  self.on = async (run) => {
    const saved = { window: globalThis.window, fetch: globalThis.fetch };
    globalThis.window = { localStorage: storage, setTimeout, clearTimeout };
    globalThis.fetch = async (_, init) => {
      if (!self.online) throw new TypeError("offline");
      self.sent++;
      const answer = await POST(new Request("http://localhost/dashboard/records", { method: "POST", headers: init.headers, body: init.body }));
      if (self.lose) throw new TypeError("the answer was lost");
      return answer;
    };
    try {
      return await run();
    } finally {
      Object.assign(globalThis, saved);
    }
  };
  /** What use-day-workouts does on every load, and when an answer brought news. */
  self.meet = (loaded = []) => {
    const mine = self.session ? [{ dayNumber: 1, raw: rawOf(self.session) }] : [];
    const copies = outbox.accountCopies(ME, loaded);
    const finished = new Set([...copies.map((c) => c.id), self.session?.id].filter((id) => id && outbox.isOver(id)));
    const { workouts } = K.meet(mine, copies, { days: [DAY], finished, unsent: outbox.unsentCopies(ME), now: NOW + 1000 });
    self.session = K.takeUp(workouts, [DAY], NOW + 1000, randomUUID).sessions[0] ?? null;
    for (const copy of copies) outbox.knowCopy(ME, copy);
    if (self.session) outbox.sendCopyIfNew(ME, PROGRAM, { dayNumber: 1, raw: rawOf(self.session) });
    return outbox.sendRecords(ME);
  };
  self.does = (...actions) => {
    self.session = step(self.session ?? W.newSession(DAY.asks), ...actions);
    self.session.id ??= randomUUID();
    outbox.sendCopy(ME, PROGRAM, { dayNumber: 1, raw: rawOf(self.session) });
    return outbox.sendRecords(ME);
  };
  self.waits = () => O.parseOutbox(store.get(O.outboxKey(ME)));
  return self;
}
const onAccount = () => [...db.running.values()].map((row) => R.accountWorkout(row));
const tick = (position, now) => ({ type: "tick", position, now: NOW + now });

test("offline ticks wait as one copy and go out later; the last answer counts, a repeat is not sent", async () => {
  const a = phone();
  await a.on(async () => {
    a.online = false;
    await a.does(tick(0, 1));
    await a.does(tick(0, 2), tick(1, 3));
    assert.equal(a.waits().length, 1);
    a.online = true;
    await a.outbox.sendRecords(ME);
    assert.deepEqual(onAccount().map((c) => JSON.parse(c.raw).ticks), [[2, 1, 0]]);
    assert.deepEqual(a.waits(), []);
    const { sent } = a;
    await a.does({ type: "go", position: 0, now: NOW });
    assert.equal(a.sent, sent, "nothing new");
  });
});

test("a tick here, a tick there: whoever hears of the other puts them together, and both end the same", async () => {
  const [a, b] = [phone(), phone()];
  await a.on(() => a.does(tick(0, 1)));
  await b.on(() => b.meet(onAccount()));
  assert.deepEqual(b.session.ticks, [1, 0, 0], "it goes on on the other phone");
  // The first page is still open and knows nothing of what the second one does.
  await b.on(() => b.does(tick(1, 10), tick(1, 11)));
  await a.on(async () => {
    await a.does(tick(0, 20));
    assert.equal(a.waits().length, 1, "it was not written over the other's work");
    await a.meet();
    assert.deepEqual(a.waits(), []);
  });
  assert.deepEqual(a.session.ticks, [2, 2, 0]);
  await b.on(() => b.meet(onAccount()));
  assert.deepEqual(b.session.ticks, [2, 2, 0]);
  assert.equal(db.running.size, 1);
});

test("a lost answer is not another phone: an undone set stays undone", async () => {
  const a = phone();
  await a.on(async () => {
    await a.does(tick(0, 1));
    a.lose = true;
    await a.does(tick(1, 2)); // it arrived, but the phone never heard
    a.lose = false;
    await a.does({ type: "undo", position: 1, now: NOW + 3 });
    assert.deepEqual(JSON.parse(onAccount()[0].raw).ticks, [1, 0, 0]);
    // The same after a reload: only the storage is left.
    a.lose = true;
    await a.does(tick(1, 4));
    a.lose = false;
    const again = phone();
    for (const [k, v] of a.store) again.store.set(k, v);
    again.session = step(a.session, { type: "undo", position: 1, now: NOW + 5 });
    await again.on(async () => {
      await again.does({ type: "go", position: 1, now: NOW + 5 });
      await again.meet(onAccount());
    });
    assert.deepEqual(again.session.ticks, [1, 0, 0]);
    assert.deepEqual(JSON.parse(onAccount()[0].raw).ticks, [1, 0, 0]);
  });
});

test("finished on one phone: dropped on the other, and a late copy never brings it back", async () => {
  const [a, b] = [phone(), phone()];
  await a.on(() => a.does(tick(0, 1)));
  await b.on(() => b.meet(onAccount()));
  const stale = onAccount();
  await a.on(async () => {
    a.outbox.recordWorkout(ME, PROGRAM, workoutOf(a.session).entry);
    a.outbox.sendCopy(ME, PROGRAM, { dayNumber: 1, raw: rawOf(step(a.session, tick(1, 9))) });
    a.session = null;
    await a.outbox.sendRecords(ME);
    await a.meet(stale);
    assert.equal(a.session, null, "the page still had the copy it was loaded with");
  });
  assert.deepEqual([db.running.size, db.workouts.size], [0, 1]);
  await b.on(async () => {
    await b.does(tick(1, 12));
    await b.meet(stale);
  });
  assert.equal(b.session, null);
  assert.deepEqual([db.running.size, db.workouts.size], [0, 1]);
});

test("let go of without a tick: the copy goes, also the one an older page still holds", async () => {
  const a = phone();
  await a.on(async () => {
    await a.does(tick(0, 1));
    const loaded = onAccount();
    await a.does({ type: "undo", position: 0, now: NOW + 5 });
    assert.equal(db.running.size, 0, "everything unticked");
    const { id, changedAt } = a.session;
    a.outbox.dropCopy(ME, PROGRAM, { id, dayNumber: 1, changedAt });
    a.session = null;
    await a.meet(loaded);
    assert.equal(a.session, null);
    assert.equal(db.running.size, 0);
  });
});

test("deleted: gone from the account and from the other phone, a tick made there meanwhile stays, and Undo brings all of it back", async () => {
  const [a, b] = [phone(), phone()];
  const discard = (p) => {
    const before = p.session;
    const gone = W.deletedSession(before, NOW + 50);
    p.session = null;
    p.outbox.discardCopy(ME, PROGRAM, before, { dayNumber: 1, raw: rawOf(gone) });
    return () => {
      p.session = { ...before, changedAt: gone.changedAt + 1 };
      p.outbox.sendCopy(ME, PROGRAM, { dayNumber: 1, raw: rawOf(p.session) });
    };
  };
  await a.on(() => a.does(tick(0, 1), tick(0, 2), tick(1, 3)));
  const loaded = onAccount();
  await b.on(() => b.meet(loaded));
  let undo;
  await a.on(async () => {
    undo = discard(a);
    await a.outbox.sendRecords(ME);
    await a.meet(loaded);
    assert.equal(a.session, null, "the page still had the copy it was loaded with");
    await a.meet(onAccount());
    assert.equal(a.session, null, "nor does its empty state come back");
  });
  await b.on(async () => {
    await b.meet(onAccount());
    assert.equal(b.session, null, "the other phone lets go of it");
  });
  await a.on(async () => {
    undo();
    await a.outbox.sendRecords(ME);
    await a.meet(onAccount());
  });
  assert.deepEqual(a.session.ticks, [2, 1, 0]);
  await b.on(() => b.meet(onAccount()));
  assert.deepEqual(b.session.ticks, [2, 1, 0], "and it is back on both");
  assert.equal(db.workouts.size, 0, "never written down as a workout");

  // Another phone that trained on meanwhile did something: that is not thrown away.
  await b.on(() => b.does(tick(2, 60)));
  await a.on(async () => {
    discard(a);
    await a.outbox.sendRecords(ME);
    await a.meet(onAccount());
  });
  assert.deepEqual(b.session.ticks, [2, 1, 1]);
  assert.ok(db.running.size === 1 && onAccount()[0].raw.includes('"ticks":[2,1,1]'), "its work is still on the account");
});

test("deleted without a connection: it goes from the account later, and a reload in between does not bring it back", async () => {
  const a = phone();
  await a.on(() => a.does(tick(0, 1)));
  const loaded = onAccount();
  a.online = false;
  await a.on(async () => {
    const before = a.session;
    a.session = null;
    a.outbox.discardCopy(ME, PROGRAM, before, { dayNumber: 1, raw: rawOf(W.deletedSession(before, NOW + 50)) });
    await a.outbox.sendRecords(ME);
    await a.meet(loaded);
    assert.equal(a.session, null);
  });
  const reloaded = phone();
  for (const [k, v] of a.store) reloaded.store.set(k, v);
  await reloaded.on(async () => {
    await reloaded.meet(loaded);
    assert.equal(reloaded.session, null, "the waiting change is the later one");
    await reloaded.meet(onAccount());
    assert.equal(reloaded.session, null);
  });
});

test("where a finished workout is: said as it is, \"Saved\" only once the account has it", async () => {
  const { whereIs } = require("../src/components/workout/outbox.ts");
  const item = workoutOf(begin());
  const state = { items: [item], onPhone: true, stuck: false, saved: new Map(), noPlace: false, news: 0 };
  assert.equal(whereIs(state, item.id), "sending");
  assert.equal(whereIs({ ...state, stuck: true }, item.id), "waiting");
  assert.equal(whereIs({ ...state, stuck: true, onPhone: false }, item.id), "page", "the phone keeps nothing: it is lost with the page");
  assert.equal(whereIs({ ...state, items: [] }, item.id), "account");
  assert.equal(whereIs({ ...state, items: [workoutOf(begin())] }, item.id), "account", "another one waits");
});

test("before 0027: one question, then none; the finished workout goes out all the same", async () => {
  fail = (call) => (call.table === "running_workouts" ? { code: "PGRST205" } : null);
  const a = phone();
  await a.on(async () => {
    await a.does(tick(0, 1));
    assert.deepEqual(a.waits(), []);
    const { sent } = a;
    await a.does(tick(0, 2));
    await a.does(tick(0, 3));
    assert.equal(a.sent, sent);
    a.outbox.recordWorkout(ME, PROGRAM, workoutOf(a.session).entry);
    await a.outbox.sendRecords(ME);
    assert.equal(db.workouts.size, 1);
  });
});

test("two phones, any order, answers lost, offline, reloads: in the end every tick is there on both", async () => {
  let seed = 11;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let round = 0; round < 60; round++) {
    db = { running: new Map(), workouts: new Map() };
    const phones = [phone(), phone()];
    await phones[0].on(() => phones[0].does(tick(0, 1)));
    await phones[1].on(() => phones[1].meet(onAccount()));
    const made = phones.map((p) => [...p.session.ticks]);
    for (let k = 0; k < 14; k++) {
      const i = rnd(2);
      const p = phones[i];
      p.online = rnd(4) > 0;
      p.lose = rnd(5) === 0;
      await p.on(async () => {
        const position = rnd(3);
        if (rnd(4) === 0) await p.meet(rnd(2) && p.online ? onAccount() : []);
        else await p.does(tick(position, 10 + k + rnd(4) * 10));
      });
      made[i] = made[i].map((n, x) => Math.max(n, p.session.ticks[x]));
    }
    for (let k = 0; k < 4; k++) for (const p of phones) await p.on(() => ((p.online = true), (p.lose = false), p.meet(onAccount())));
    const want = made[0].map((n, x) => Math.max(n, made[1][x]));
    for (const p of phones) assert.deepEqual(p.session.ticks, want, `round ${round}`);
    assert.deepEqual(JSON.parse(onAccount()[0].raw).ticks, want, `round ${round}, the account`);
    for (const p of phones) assert.deepEqual(p.waits(), []);
  }
});

test("an older copy that came with the page is this phone's own past: an undone set does not come back, and nothing is put together again and again", async () => {
  const a = phone();
  await a.on(async () => {
    await a.does(tick(0, 1), tick(1, 2));
    const loaded = onAccount();
    await a.does({ type: "undo", position: 1, now: NOW + 3 }); // confirmed: the page's own copy is old now
    a.online = false;
    await a.does(tick(2, 4)); // waits
    const { changedAt } = a.session;
    for (let k = 0; k < 3; k++) await a.meet(loaded);
    assert.deepEqual([a.session.ticks, a.session.changedAt], [[1, 0, 1], changedAt]);
    a.online = true;
    await a.outbox.sendRecords(ME);
    assert.deepEqual(JSON.parse(onAccount()[0].raw).ticks, [1, 0, 1]);
  });
});

test("two tabs of one phone: what one heard counts for the other, and they do not repeat each other", async () => {
  const a = phone();
  await a.on(async () => {
    await a.does(tick(0, 1));
    const b = phone();
    b.store = a.store;
    const loaded = onAccount();
    await a.does(tick(1, 2));
    // The second tab read the phone when the first one wrote; its own memory only knows what it was loaded with.
    b.session = a.session;
    const { sent } = a;
    const saved = { fetch: globalThis.fetch };
    await b.outbox.sendRecords(ME);
    b.outbox.knowCopy(ME, loaded[0]);
    b.outbox.sendCopyIfNew(ME, PROGRAM, { dayNumber: 1, raw: rawOf(b.session) });
    await b.outbox.sendRecords(ME);
    assert.equal(a.sent, sent, "it arrived already");
    await b.does({ type: "undo", position: 1, now: NOW + 5 });
    Object.assign(globalThis, saved);
    assert.deepEqual(JSON.parse(onAccount()[0].raw).ticks, [1, 0, 0], "an undo in the second tab stays undone");
    assert.deepEqual(a.waits(), []);
  });
});

test("the versions a phone knows: the latest per workout, the newest twenty, broken data gives none", () => {
  let copies = {};
  for (let k = 0; k < 25; k++) copies = O.withCopy(copies, `w${k}`, k + 1);
  assert.deepEqual([Object.keys(copies).length, copies.w4, copies.w24], [20, undefined, 25]);
  assert.equal(O.withCopy(copies, "w24", 3), copies, "never back");
  assert.equal(O.withCopy(copies, "w5", 99).w5, 99);
  for (const raw of [null, "", "{", "[]", '"x"', '{"a":"b"}']) assert.deepEqual(O.parseCopies(raw), {});
});
