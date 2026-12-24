/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
/** A running workout meets its program again: nothing that was ticked is thrown away. */
const test = require("node:test");
const assert = require("node:assert/strict");
require("./load-ts.cjs");
const W = require("../src/lib/workout.ts");
const { takeUp, closeForgotten, meet } = require("../src/lib/workout-keep.ts");

const T0 = Date.parse("2026-12-14T17:00:00Z");
const HOUR = 3_600_000;
const day = (title, names, over = {}) => {
  const exercises = names.map((name) => ({ name, sets: 3, reps: "8-12", instructions: null, libraryId: null, ...over[name] }));
  return { title, print: W.dayFingerprint(names), asks: exercises.map(W.exerciseAsk) };
};
const UPPER = day("Upper body", ["Press", "Row", "Curl"]);
const LOWER = day("Lower body", ["Squat", "Hinge"]);
/** Ticked `counts` sets on the day's exercises, on the last one of them now. */
const trained = (d, counts, id = "rec-1") => {
  let s = W.newSession(d.asks);
  counts.forEach((n, position) => {
    for (let k = 0; k < n; k++) s = W.workoutStep(s, { type: "tick", position, now: T0 + position * 60_000 + k * 1000 }, d.asks);
    if (n) s = W.workoutStep(s, { type: "go", position, now: T0 }, d.asks);
  });
  return { ...s, id };
};
const store = (dayNumber, d, s) => ({ dayNumber, raw: W.serializeSession(s, d.print, d) });
let made = 0;
const newId = () => `new-${++made}`;

test("an unchanged day goes on exactly as it was", () => {
  const s = trained(UPPER, [3, 1]);
  const out = takeUp([store(1, UPPER, s)], [UPPER, LOWER], T0 + HOUR, newId);
  assert.deepEqual(out.sessions, { 0: s });
  assert.equal(store(1, UPPER, out.sessions[0]).raw, store(1, UPPER, s).raw, "nothing to store anew");
  assert.deepEqual(out.closed, []);
});

test("Alişan adds, renames and reorders exercises in the middle of a workout: the ticks move along", () => {
  const s = trained(UPPER, [3, 2]);
  const edited = day("Upper body", ["Warm-up", "Row", "Press", "Fly"]);
  const out = takeUp([store(1, UPPER, s)], [edited, LOWER], T0 + HOUR, newId);
  assert.deepEqual(out.sessions[0].ticks, [0, 2, 3, 0]);
  assert.equal(out.sessions[0].at, 1, "still at the row");
  assert.equal(out.sessions[0].id, "rec-1");
  assert.equal(out.sessions[0].startedAt, s.startedAt);
  assert.notEqual(store(1, edited, out.sessions[0]).raw, store(1, UPPER, s).raw, "stored anew under the new exercises");
  const fewer = day("Upper body", ["Row", "Press", "Dip"], { Press: { sets: 2 } });
  assert.deepEqual(takeUp([store(1, UPPER, s)], [fewer], T0, newId).sessions[0].ticks, [2, 2, 0]);
});

test("a day put in front: the workout follows its day", () => {
  const s = trained(UPPER, [1]);
  const out = takeUp([store(1, UPPER, s)], [day("Mobility", ["Cat-Cow"]), UPPER, LOWER], T0, newId);
  assert.deepEqual(Object.keys(out.sessions), ["1"]);
  assert.deepEqual(out.sessions[1].ticks, [1, 0, 0]);
  // Two workouts change places with their days.
  const both = takeUp([store(1, UPPER, s), store(2, LOWER, trained(LOWER, [2], "rec-2"))], [LOWER, UPPER], T0, newId);
  assert.deepEqual([both.sessions[0].id, both.sessions[1].id], ["rec-2", "rec-1"]);
});

test("the day is gone: what was ticked is written down as of its last tick", () => {
  const s = trained(UPPER, [3, 1]);
  const out = takeUp([store(1, UPPER, s)], [LOWER], T0 + HOUR, newId);
  assert.deepEqual(out.sessions, {});
  assert.equal(out.closed.length, 1);
  const [entry] = out.closed;
  assert.deepEqual([entry.id, entry.dayTitle, entry.finishedAt, entry.done, entry.total], ["rec-1", "Upper body", s.lastTickAt, 1, 3]);
  assert.deepEqual(entry.exercises.map((e) => [e.name, e.done, e.state]), [["Press", 3, "done"], ["Row", 1, "part"], ["Curl", 0, "none"]]);
  // Only looked at, or only skipped: nothing to write down.
  assert.deepEqual(takeUp([store(1, UPPER, trained(UPPER, []))], [LOWER], T0, newId).closed, []);
});

test("forgotten for 12 hours: written down with the exercises as they were, also when the day was edited", () => {
  const s = trained(UPPER, [3, 3]);
  const later = T0 + 20 * HOUR;
  for (const days of [[UPPER], [day("Upper body", ["Row", "Dip"])], [day("Mobility", ["Cat-Cow"]), UPPER]]) {
    const out = takeUp([store(1, UPPER, s)], days, later, newId);
    assert.deepEqual(out.sessions, {});
    assert.deepEqual(out.closed.map((e) => [e.id, e.finishedAt, e.done, e.total]), [["rec-1", s.lastTickAt, 2, 3]]);
  }
});

test("the old list kept no day: it goes on while the day is the same, and is let go of when it is not", () => {
  const v2 = JSON.stringify({ v: 2, fp: UPPER.print, startedAt: T0, lastTickAt: T0, ticks: [2, 0, 0], hidden: [false, false, false], open: null, finishedAt: null });
  assert.deepEqual(takeUp([{ dayNumber: 1, raw: v2 }], [UPPER], T0, newId).sessions[0].ticks, [2, 0, 0]);
  const old = takeUp([{ dayNumber: 1, raw: v2 }], [UPPER], T0 + 20 * HOUR, newId);
  assert.match(old.closed[0].id, /^new-/);
  assert.equal(old.closed[0].done, 0);
  assert.deepEqual(takeUp([{ dayNumber: 1, raw: v2 }], [LOWER], T0, newId), { sessions: {}, closed: [] });
  for (const raw of ["", "{", "null", "[]", JSON.stringify({ v: 3, fp: "x", day: { title: "a", asks: [{}] } })]) {
    assert.deepEqual(takeUp([{ dayNumber: 1, raw }], [UPPER], T0, newId), { sessions: {}, closed: [] }, raw);
  }
});

test("a skip without a tick does not last forever", () => {
  const s = W.workoutStep(W.newSession(UPPER.asks), { type: "skip", position: 0, hurts: true, now: T0 }, UPPER.asks);
  assert.deepEqual(takeUp([store(1, UPPER, s)], [UPPER], T0 + HOUR, newId).sessions[0].skipped, [true, false, false]);
  assert.deepEqual(takeUp([store(1, UPPER, s)], [UPPER], T0 + 13 * HOUR, newId), { sessions: {}, closed: [] });
  // Its time is not the start of the workout.
  const started = W.workoutStep(s, { type: "stopwatch", now: T0 + 2 * HOUR }, UPPER.asks);
  assert.deepEqual([started.startedAt, started.lastTickAt], [T0 + 2 * HOUR, T0 + 2 * HOUR]);
});

test("a program that is not open: forgotten workouts are written down, running ones wait", () => {
  const stored = [store(1, UPPER, trained(UPPER, [3])), store(2, LOWER, trained(LOWER, []))];
  assert.deepEqual(closeForgotten(stored, T0 + HOUR, newId), { closed: [], gone: [] });
  const late = closeForgotten(stored, T0 + 20 * HOUR, newId);
  assert.deepEqual([late.closed.map((e) => e.id), late.gone], [["rec-1"], [1]]);
  // Signing out: the phone lets go of all of them.
  const all = closeForgotten(stored, T0 + HOUR, newId, true);
  assert.deepEqual([all.closed.length, all.gone], [1, [1, 2]]);
});

test("finished the next morning: the workout belongs to the evening before", () => {
  const s = trained(UPPER, [3]);
  assert.equal(W.endedAt(s, s.lastTickAt + 5 * 60_000), s.lastTickAt + 5 * 60_000);
  assert.equal(W.endedAt(s, T0 + 11 * HOUR), s.lastTickAt);
  assert.equal(W.workoutSeconds(s, T0 + 11 * HOUR), Math.max(1, Math.round((s.lastTickAt - s.startedAt) / 1000)));
});

// ---------------------------------------------------------------------------
// The phone and the account meet

const NOW = T0 + HOUR;
const did = (s, d, ...actions) => actions.reduce((next, a) => W.workoutStep(next, a, d.asks), s);
const copy = (dayNumber, d, s) => ({ ...store(dayNumber, d, s), id: s.id, program: "p", changedAt: s.changedAt });
/** `unsent`: id to the versions of the copy this phone knows: confirmed up to the first one, the others sent since. */
const met = (phone, account, { days = [UPPER, LOWER], finished = [], unsent = {}, now = NOW } = {}) =>
  meet(phone, account, { days, finished: new Set(finished), unsent: new Map(Object.entries(unsent).map(([id, [upTo = 0, ...sent]]) => [id, { upTo, sent }])), now });
const read = ({ dayNumber, raw }) => ({ dayNumber, ...JSON.parse(raw) });
const T = (ms) => T0 + 10 * 60_000 + ms;

test("every change has its own, later moment, also when the phone's clock was put back; a swipe is not one", () => {
  const s = did(W.newSession(UPPER.asks), UPPER, { type: "tick", position: 0, now: T0 });
  assert.equal(s.changedAt, T0);
  assert.equal(did(s, UPPER, { type: "go", position: 1, now: T0 + 5 }).changedAt, T0);
  assert.equal(did(s, UPPER, { type: "undo", position: 0, now: T0 - HOUR }).changedAt, T0 + 1);
  for (const a of [{ type: "tick", position: 1 }, { type: "skip", position: 1, hurts: true }, { type: "stopwatch" }, { type: "setAbove", position: 2 }])
    assert.equal(did(s, UPPER, { ...a, now: T0 + 9 }).changedAt, T0 + 9, a.type);
  assert.equal(did(s, UPPER, { type: "tick", position: 9, now: T0 + 9 }), s, "nothing happened");
  // One from before this round: its last tick.
  const { changedAt, ...old } = s;
  assert.equal(W.parseStoredSession(W.serializeSession(old, UPPER.print, UPPER), UPPER.print, UPPER.asks).changedAt, changedAt);
});

test("meet 1, finished already: the unfinished one is dropped, on the phone and from the account", () => {
  const s = trained(UPPER, [3, 1]);
  assert.deepEqual(met([store(1, UPPER, s)], [], { finished: ["rec-1"] }), { workouts: [], absorbed: [] });
  assert.deepEqual(met([], [copy(1, UPPER, s)], { finished: ["rec-1"] }).workouts, []);
  assert.deepEqual(met([store(1, UPPER, s)], [copy(1, UPPER, s)], { finished: ["rec-1"], unsent: { "rec-1": [] } }).workouts, []);
});

test("meet 2, only on the account: it goes on here as if this phone had kept it", () => {
  const s = trained(UPPER, [3, 1]);
  const out = met([], [copy(1, UPPER, s)]);
  assert.deepEqual(takeUp(out.workouts, [UPPER, LOWER], NOW, newId).sessions, { 0: s });
  // As with one of its own: Alişan edited the day, or it was forgotten for 12 hours.
  const edited = day("Upper body", ["Warm-up", "Press", "Row"]);
  assert.deepEqual(takeUp(met([], [copy(1, UPPER, s)], { days: [edited] }).workouts, [edited], NOW, newId).sessions[0].ticks, [0, 3, 1]);
  assert.deepEqual(takeUp(met([], [copy(1, UPPER, s)], { now: T0 + 20 * HOUR }).workouts, [UPPER], T0 + 20 * HOUR, newId).closed.map((e) => e.id), ["rec-1"]);
  // jsonb gives the fields back in another order.
  const { v, ticks, ...rest } = JSON.parse(copy(1, UPPER, s).raw);
  assert.deepEqual(takeUp(met([], [{ ...copy(1, UPPER, s), raw: JSON.stringify({ ticks, ...rest, v }) }]).workouts, [UPPER], NOW, newId).sessions[0], s);
});

test("meet 3, the same workout on both: the later change wins, so an undone set stays undone", () => {
  const s = trained(UPPER, [3, 2]);
  const undone = did(s, UPPER, { type: "undo", position: 1, now: T(1) });
  const mine = [store(1, UPPER, undone)];
  const same = met(mine, [copy(1, UPPER, s)]);
  assert.equal(same.workouts[0], mine[0], "the phone is later: untouched");
  assert.equal(met(mine, [copy(1, UPPER, s)], { unsent: { "rec-1": [s.changedAt, undone.changedAt] } }).workouts[0], mine[0], "also while the undo waits to be sent");
  assert.deepEqual(read(met([store(1, UPPER, s)], [copy(1, UPPER, undone)]).workouts[0]).ticks, [3, 1, 0], "the account is later, nothing waits here");
  assert.equal(met(mine, [copy(1, UPPER, undone)]).workouts[0], mine[0], "the same change: nothing to do");
});

test("meet 4, two phones went on separately: the higher count per exercise, whichever was later", () => {
  const s = trained(UPPER, [1, 1]);
  const here = did(s, UPPER, { type: "tick", position: 0, now: T(1) }, { type: "tick", position: 0, now: T(2) }, { type: "undo", position: 1, now: T(3) });
  for (const [when, at] of [["the account is later", T(9)], ["this phone is later", T(0)]]) {
    const there = did(s, UPPER, { type: "tick", position: 2, now: at });
    const out = met([store(1, UPPER, here)], [copy(1, UPPER, there)], { unsent: { "rec-1": [s.changedAt, here.changedAt] } });
    const one = read(out.workouts[0]);
    assert.deepEqual(one.ticks, [3, 1, 1], when);
    assert.equal(one.id, "rec-1");
    assert.equal(one.changedAt, Math.max(here.changedAt, there.changedAt) + 1, "newer than both");
    assert.equal(out.workouts.length, 1);
    // Met again before it was sent, now that the version there is known: it stays as it is.
    const again = met(out.workouts, [copy(1, UPPER, there)], { unsent: { "rec-1": [there.changedAt, one.changedAt] } });
    assert.equal(again.workouts[0], out.workouts[0]);
  }
  // One phone's clock was ahead, so both counted on from the same moment.
  const twin = { ...did(s, UPPER, { type: "tick", position: 2, now: 0 }) };
  const mine = did(s, UPPER, { type: "tick", position: 0, now: 0 });
  assert.equal(twin.changedAt, mine.changedAt);
  assert.deepEqual(read(met([store(1, UPPER, mine)], [copy(1, UPPER, twin)], { unsent: { "rec-1": [mine.changedAt] } }).workouts[0]).ticks, [2, 1, 1]);
  // A skip comes along with the count it belongs to.
  const hurt = did(s, UPPER, { type: "skip", position: 1, hurts: true, now: T(1) });
  const more = did(s, UPPER, { type: "tick", position: 1, now: T(2) });
  const both = read(met([store(1, UPPER, hurt)], [copy(1, UPPER, more)], { unsent: { "rec-1": [hurt.changedAt] } }).workouts[0]);
  assert.deepEqual([both.ticks[1], both.skipped[1]], [2, false]);
});

test("meet 4, while Alişan edited the day in between: both are put on the day as it is now", () => {
  const edited = day("Upper body", ["Fly", "Press", "Row"]);
  const s = trained(UPPER, [1, 0, 0]);
  const here = { ...takeUp([store(1, UPPER, s)], [edited], T0, newId).sessions[0] };
  const mine = did(here, edited, { type: "tick", position: 0, now: T(1) });
  const there = did(s, UPPER, { type: "tick", position: 1, now: T(5) });
  const out = met([store(1, edited, mine)], [copy(1, UPPER, there)], { days: [edited], unsent: { "rec-1": [mine.changedAt] } });
  assert.deepEqual(read(out.workouts[0]).ticks, [1, 1, 1], "the new exercise ticked here, the old one there");
  assert.equal(read(out.workouts[0]).fp, edited.print);
});

test("meet 5, two different unfinished workouts of the same day: one, the earlier start, the higher count", () => {
  const first = trained(UPPER, [3, 1], "rec-1");
  let second = did({ ...W.newSession(UPPER.asks) }, UPPER, { type: "tick", position: 1, now: T(0) }, { type: "tick", position: 1, now: T(1) }, { type: "tick", position: 2, now: T(2) });
  second = { ...second, id: "rec-2" };
  for (const [mine, theirs] of [[first, second], [second, first]]) {
    const out = met([store(1, UPPER, mine)], [copy(1, UPPER, theirs)], { unsent: { [mine.id]: [mine.changedAt] } });
    assert.equal(out.workouts.length, 1);
    const one = read(out.workouts[0]);
    assert.deepEqual([one.id, one.startedAt, one.ticks], ["rec-1", T0, [3, 2, 1]]);
    assert.deepEqual(out.absorbed, [{ id: "rec-2", changedAt: second.changedAt }], "its own copy can go");
    assert.ok(W.stopwatchMs(one, NOW) >= NOW - T0, "the time of the longer one");
  }
  // Another day is another workout, and the phone's own ones are never mixed.
  const lower = trained(LOWER, [2], "rec-3");
  assert.equal(met([store(1, UPPER, first)], [copy(2, LOWER, lower)]).workouts.length, 2);
  const twin = day("Upper body", ["Press", "Row", "Curl", "Dip"]);
  assert.equal(met([store(1, UPPER, first), store(2, twin, trained(twin, [1], "rec-4"))], [], { days: [UPPER, twin] }).workouts.length, 2);
  // Left alone since Monday: that was another training. It is written down, today's goes on.
  const today = { ...trained(UPPER, [1], "rec-5"), startedAt: NOW - 1000, lastTickAt: NOW, changedAt: NOW };
  const old = { ...first, startedAt: first.startedAt - 70 * HOUR, lastTickAt: first.lastTickAt - 70 * HOUR, changedAt: first.changedAt - 70 * HOUR };
  const apart = met([store(1, UPPER, today)], [copy(1, UPPER, old)]);
  const up = takeUp(apart.workouts, [UPPER, LOWER], NOW, newId);
  assert.deepEqual([up.sessions[0].id, up.closed.map((e) => e.id)], ["rec-5", ["rec-1"]]);
});

test("meet: deleted by the client, on any phone: gone, never written down, and its trace goes after 90 days", () => {
  const s = trained(UPPER, [3, 1]);
  const gone = W.deletedSession(s, T0 + 5 * 60_000);
  assert.deepEqual([W.hasTicks(gone), W.worthKeeping(gone), W.isEmptied(gone), gone.id], [false, false, false, s.id]);
  const copy = { id: "rec-1", program: "p", changedAt: gone.changedAt, ...store(1, UPPER, gone) };
  const at = (now, phone = [store(1, UPPER, s)]) => meet(phone, [copy], { days: [UPPER, LOWER], finished: new Set(), unsent: new Map(), now });
  // The tablet that was left open comes back after a week: it neither goes on nor is it written down as forgotten.
  for (const later of [HOUR, 7 * 24 * HOUR]) assert.deepEqual(at(T0 + later), { workouts: [], absorbed: [] });
  assert.deepEqual(at(T0 + 91 * 24 * HOUR).absorbed, [{ id: "rec-1", changedAt: gone.changedAt }]);
  // A new workout on the same day is another one.
  const next = store(1, UPPER, { ...trained(UPPER, [1], "rec-2"), changedAt: gone.changedAt + 60_000 });
  assert.deepEqual(at(T0 + HOUR, [next]), { workouts: [next], absorbed: [] });
});

test("meet: nothing that was done disappears, in any order of two phones and one edit", () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const edited = day("Upper body", ["Curl", "Press", "Row", "Fly"]);
  for (let round = 0; round < 400; round++) {
    const start = trained(UPPER, [rnd(3), rnd(3), 1]);
    const go = (s, at) => Array.from({ length: 1 + rnd(4) }).reduce((next, _, k) => did(next, UPPER, { type: "tick", position: rnd(3), now: at + k }), s);
    const [here, there] = [go(start, T(rnd(500))), go(start, T(rnd(500)))];
    const days = rnd(2) ? [UPPER, LOWER] : [LOWER, edited];
    const out = met([store(1, UPPER, here)], [copy(1, UPPER, there)], { days, unsent: { "rec-1": [start.changedAt, here.changedAt] } });
    const up = takeUp(out.workouts, days, NOW, newId);
    const [i] = Object.keys(up.sessions).map(Number);
    const ticks = Object.fromEntries(days[i].asks.map((a, k) => [a.name, up.sessions[i].ticks[k]]));
    UPPER.asks.forEach((a, k) => assert.equal(ticks[a.name], Math.max(here.ticks[k], there.ticks[k]), `round ${round}: ${a.name}`));
  }
});

test("meet: a broken copy, or one whose id is not its own, is left alone", () => {
  const s = trained(UPPER, [1]);
  for (const bad of [{ ...copy(1, UPPER, s), raw: "{" }, { ...copy(1, UPPER, s), id: "other" }, { ...copy(1, UPPER, s), raw: "{}" }]) assert.deepEqual(met([], [bad]).workouts, []);
  const v2 = { dayNumber: 1, raw: JSON.stringify({ v: 2, fp: UPPER.print, startedAt: T0, lastTickAt: T0, ticks: [2, 0, 0], hidden: [false, false, false], open: null, finishedAt: null }) };
  assert.equal(met([v2], [copy(2, LOWER, trained(LOWER, [1]))]).workouts[0], v2, "the old list's one stays the phone's own");
});

test("a page from before Alişan's last save knows that it is behind, and leaves the newer workout alone", () => {
  const { isBehind, readKept } = require("../src/lib/workout-keep.ts");
  const [old, edited] = [{ ...UPPER, asOf: T0 }, { ...day("Upper body", ["Press", "Fly", "Row", "Curl"]), asOf: T0 + 60_000 }];
  const s = did(trained(edited, [1, 1]), edited, { type: "tick", position: 1, now: T(1) });
  const kept = readKept(store(1, edited, s).raw);
  assert.equal(kept.day.asOf, T0 + 60_000, "kept with the workout, on the phone and on the account");
  assert.equal(isBehind(kept, [old, LOWER]), true);
  assert.equal(isBehind(kept, [{ ...edited, asOf: T0 }]), false, "the same exercises: nothing to miss");
  assert.equal(isBehind(readKept(store(1, old, trained(UPPER, [1])).raw), [edited]), false, "the newer page takes the older workout up");
  assert.equal(isBehind(kept, [UPPER]), false, "the private link's page does not know when it was read");
  // Neither day is here (another program is open): the newer of the two takes both.
  const there = did(trained(old, [1]), old, { type: "tick", position: 2, now: T(9) });
  for (const [mine, theirs] of [[store(1, edited, s), copy(1, old, there)], [store(1, old, there), copy(1, edited, s)]]) {
    const out = met([mine], [theirs], { days: [], unsent: { "rec-1": [1] } });
    assert.deepEqual(read(out.workouts[0]).ticks, [1, 2, 0, 1]);
  }
});
