/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
/** A running workout meets its program again: nothing that was ticked is thrown away. */
const test = require("node:test");
const assert = require("node:assert/strict");
require("./load-ts.cjs");
const W = require("../src/lib/workout.ts");
const { takeUp, closeForgotten } = require("../src/lib/workout-keep.ts");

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
  assert.deepEqual([...out.stay], [1]);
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
  assert.deepEqual([...out.stay], [], "stored anew under the new exercises");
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
    assert.deepEqual([...out.stay], []);
    assert.deepEqual(out.closed.map((e) => [e.id, e.finishedAt, e.done, e.total]), [["rec-1", s.lastTickAt, 2, 3]]);
  }
});

test("the old list kept no day: it goes on while the day is the same, and is let go of when it is not", () => {
  const v2 = JSON.stringify({ v: 2, fp: UPPER.print, startedAt: T0, lastTickAt: T0, ticks: [2, 0, 0], hidden: [false, false, false], open: null, finishedAt: null });
  assert.deepEqual(takeUp([{ dayNumber: 1, raw: v2 }], [UPPER], T0, newId).sessions[0].ticks, [2, 0, 0]);
  const old = takeUp([{ dayNumber: 1, raw: v2 }], [UPPER], T0 + 20 * HOUR, newId);
  assert.match(old.closed[0].id, /^new-/);
  assert.equal(old.closed[0].done, 0);
  assert.deepEqual(takeUp([{ dayNumber: 1, raw: v2 }], [LOWER], T0, newId), { sessions: {}, closed: [], stay: new Set() });
  for (const raw of ["", "{", "null", "[]", JSON.stringify({ v: 3, fp: "x", day: { title: "a", asks: [{}] } })]) {
    assert.deepEqual(takeUp([{ dayNumber: 1, raw }], [UPPER], T0, newId), { sessions: {}, closed: [], stay: new Set() }, raw);
  }
});

test("a skip without a tick does not last forever", () => {
  const s = W.workoutStep(W.newSession(UPPER.asks), { type: "skip", position: 0, hurts: true, now: T0 }, UPPER.asks);
  assert.deepEqual(takeUp([store(1, UPPER, s)], [UPPER], T0 + HOUR, newId).sessions[0].skipped, [true, false, false]);
  assert.deepEqual(takeUp([store(1, UPPER, s)], [UPPER], T0 + 13 * HOUR, newId), { sessions: {}, closed: [], stay: new Set() });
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
