/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Workout mode logic (src/lib/workout.ts), the workout that runs INSIDE the
// programme list: what one exercise asks for (units = sets x sides), the tick
// rule, the Up next card and its variants, the ring timer with its extra
// time, finishing (the log entry), the 12 h auto-close, the log and the
// localStorage format. Pure: every action carries its own `now`.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");

const W = require("../src/lib/workout.ts");
const {
  exerciseAsk,
  workoutCoaching,
  newSession,
  workoutStep,
  isRequired,
  isComplete,
  nextForward,
  leftoverAbove,
  upNextView,
  upNextFraction,
  upNextDue,
  allRequiredTicked,
  progressFraction,
  currentPosition,
  elapsedMinutes,
  hasTicks,
  timerState,
  timedUnit,
  tickLayout,
  tickColumns,
  finishEntry,
  singleDoneEntry,
  isStale,
  addLogEntry,
  removeLogEntry,
  lastEntryFor,
  serializeLog,
  parseLog,
  workoutStorageKey,
  workoutLogKey,
  LEGACY_WORKOUT_PREFIX,
  dayFingerprint,
  serializeSession,
  parseStoredSession,
  UP_NEXT_MS,
  DOUBLE_TAP_MS,
  WORKOUT_AUTO_CLOSE_MS,
  WORKOUT_LOG_MAX,
} = W;

const T0 = 1_700_000_000_000;
const MIN = 60_000;

// One day with every kind of dose.
const DAY = [
  { name: "Mini-Band Clamshell", sets: 3, reps: "8-12 reps each side", instructions: "Goal: hips" }, // 0: 3 sets (reps each side is NOT two units)
  { name: "Isometric Neck Rotation", sets: 1, reps: "8 reps, hold 3-5 sec", instructions: null }, // 1: one unit, hold
  { name: "Hip Flexor Stretch", sets: null, reps: "30-45 sec each side", instructions: null }, // 2: timed each side = 2 units
  { name: "Wall Jefferson Curl", sets: null, reps: "Follow the video", instructions: null }, // 3: free, one unit
  { name: "Seated Cable Row", sets: 3, reps: "10", instructions: "OPTIONAL!!!\nGoal: extra" }, // 4: optional, 3 units
  { name: "Leg Curl", sets: null, reps: "8-12", instructions: null }, // 5: one unit
];
const ASKS = DAY.map(exerciseAsk);
const act = (s, action) => workoutStep(s, action, ASKS);
const tick = (s, position, box, now) => act(s, { type: "tick", position, box, now });
/** Tick every unit of a row, one box at a time. */
const fill = (s, position, now) => {
  let out = s;
  for (let k = out.ticks[position]; k < ASKS[position].units; k++) out = tick(out, position, k, now);
  return out;
};
const openAt = (s, position, now) => act(s, { type: "open", position, now });

// ---------------------------------------------------------------------------
// What one exercise asks for

test("exerciseAsk: units = sets (null -> 1) x sides (2 only for a timed each side); dose kind, hold, free, optional", () => {
  const [clam, neck, hip, curl, row, leg] = ASKS;
  assert.equal(clam.name, "Mini-Band Clamshell");
  assert.deepEqual([clam.sets, clam.timedSides, clam.units], [3, 1, 3], "reps each side is not a timer: one unit per set");
  assert.equal(clam.kind, "reps");
  assert.equal(clam.side, true);
  assert.equal(clam.amount, "8-12");
  assert.equal(clam.optional, false);

  assert.equal(neck.kind, "reps_hold");
  assert.deepEqual([neck.amount, neck.hold, neck.holdUnit, neck.units], ["8", "3-5", "sec", 1]);

  assert.equal(hip.kind, "time");
  assert.deepEqual([hip.sets, hip.timedSides, hip.units], [1, 2, 2]);
  assert.deepEqual([hip.lowSec, hip.highSec, hip.unit, hip.amount], [30, 45, "sec", "30-45"]);

  assert.equal(curl.kind, "free");
  assert.equal(curl.units, 1);
  assert.equal(row.optional, true);
  assert.equal(row.units, 3);
  assert.equal(leg.units, 1);

  const minutes = exerciseAsk({ name: "Breathing", sets: 1, reps: "3 min", instructions: null });
  assert.deepEqual([minutes.kind, minutes.lowSec, minutes.highSec, minutes.units], ["time", 180, 180, 1]);
  const setSides = exerciseAsk({ name: "Side Plank", sets: 3, reps: "20 sec each side", instructions: null });
  assert.deepEqual([setSides.sets, setSides.timedSides, setSides.units], [3, 2, 6]);
  const empty = exerciseAsk({ name: "Daily routine", sets: 0, reps: null, instructions: "" });
  assert.deepEqual([empty.kind, empty.free, empty.sets, empty.units], ["free", "", 1, 1]);
});

test("workoutCoaching: goal and tempo apart; How to without the goal, the tempo and the text's Sets x Reps", () => {
  const text = [
    "Goal: Improve femoral nerve mobility.",
    "",
    "Sets x Reps: 2 x 15",
    "Tempo: 2 seconds each direction,",
    "without holding the end position.",
    "",
    "Cues",
    "- Lie on your side.",
    "- Keep your pelvis stable.",
    "",
    "Important: Stop if tingling increases.",
  ].join("\n");
  const c = workoutCoaching(text);
  assert.equal(c.goal.length, 1);
  assert.match(JSON.stringify(c.goal), /Improve femoral nerve mobility/);
  assert.equal(c.tempo, "2 seconds each direction, without holding the end position.");
  assert.deepEqual(c.howTo.sections.map((s) => s.kind), ["cues", "box"]);
  assert.doesNotMatch(JSON.stringify(c.howTo), /2 x 15|Improve femoral|2 seconds/);
  assert.deepEqual(workoutCoaching(null), { goal: [], tempo: null, howTo: { optional: false, sections: [] } });
});

test("tickLayout: one unit, sets, sides, sets x sides; 4 boxes as a 2 x 2 grid", () => {
  assert.equal(tickLayout(ASKS[1]), "single");
  assert.equal(tickLayout(ASKS[0]), "sets");
  assert.equal(tickLayout(ASKS[2]), "sides");
  assert.equal(tickLayout(exerciseAsk({ name: "x", sets: 3, reps: "20 sec each side", instructions: null })), "set-sides");
  assert.equal(tickLayout(exerciseAsk({ name: "x", sets: 1, reps: "30 sec", instructions: null })), "single", "timed without sides: the ring + Mark as done");
  assert.equal(tickColumns(1), 1);
  assert.equal(tickColumns(2), 2);
  assert.equal(tickColumns(3), 3);
  assert.equal(tickColumns(4), 2);
  assert.equal(tickColumns(5), 3);
  assert.equal(tickColumns(6), 3);
});

// ---------------------------------------------------------------------------
// Session and the tick rule

test("a new session: nothing ticked or hidden, the first row open, no card, no timer", () => {
  const s = newSession(ASKS, T0);
  assert.deepEqual(s.ticks, [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(s.hidden, [false, false, false, false, false, false]);
  assert.deepEqual(s.accepted, [false, false, false, false, false, false]);
  assert.equal(s.open, 0);
  assert.equal(s.upNext, null);
  assert.equal(s.timer, null);
  assert.equal(s.startedAt, T0);
  assert.equal(s.lastTickAt, T0);
  assert.equal(s.finishedAt, null);
  assert.equal(hasTicks(s), false);
});

test("tick rule: an unticked box k sets k + 1; a ticked box removes ONE tick, never several", () => {
  let s = newSession(ASKS, T0);
  s = tick(s, 0, 0, T0 + 1000);
  assert.equal(s.ticks[0], 1);
  assert.equal(s.lastTickAt, T0 + 1000);
  s = tick(s, 0, 2, T0 + 2000);
  assert.equal(s.ticks[0], 3, "tapping box 3 ticks up to it");
  s = tick(s, 0, 0, T0 + 3000);
  assert.equal(s.ticks[0], 2, "tapping ticked box 1 removes one tick, not two");
  s = tick(s, 0, 1, T0 + 4000);
  assert.equal(s.ticks[0], 1);
  assert.equal(s.lastTickAt, T0 + 4000, "unticking counts as a tick action too");
  // Out of range, negative or fractional boxes are ignored (same object).
  assert.equal(tick(s, 0, 3, T0 + 5000), s);
  assert.equal(tick(s, 0, -1, T0 + 5000), s);
  assert.equal(tick(s, 0, 0.5, T0 + 5000), s);
  assert.equal(tick(s, 9, 0, T0 + 5000), s);
});

test("any number of units: 5 sets complete box by box, and a long row of 8 sets completes", () => {
  const asks = [
    exerciseAsk({ name: "Five", sets: 5, reps: "10", instructions: null }),
    exerciseAsk({ name: "Eight", sets: 8, reps: "10", instructions: null }),
  ];
  let s = newSession(asks, T0);
  for (let k = 0; k < 5; k++) s = workoutStep(s, { type: "tick", position: 0, box: k, now: T0 + k }, asks);
  assert.equal(s.ticks[0], 5);
  assert.equal(isComplete(s, asks, 0), true);
  assert.equal(s.upNext?.from, 0, "the fifth tick completes the row");
  s = workoutStep(s, { type: "open", position: 1, now: T0 + 10 }, asks);
  s = workoutStep(s, { type: "tick", position: 1, box: 7, now: T0 + 11 }, asks);
  assert.equal(s.ticks[1], 8);
  assert.equal(isComplete(s, asks, 1), true);
});

test("completing the open row shows the Up next card; unticking it takes the card away", () => {
  let s = newSession(ASKS, T0);
  s = tick(s, 0, 0, T0 + 1000);
  s = tick(s, 0, 1, T0 + 2000);
  assert.equal(s.upNext, null);
  s = tick(s, 0, 2, T0 + 3000);
  assert.deepEqual(s.upNext, { from: 0, startedAt: T0 + 3000, held: false });
  s = tick(s, 0, 2, T0 + 4000);
  assert.equal(s.ticks[0], 2);
  assert.equal(s.upNext, null, "no longer complete: no card");
});

test("ticking an optional row means doing it (accepted); a hidden row takes no ticks", () => {
  let s = openAt(newSession(ASKS, T0), 4, T0);
  assert.equal(isRequired(s, ASKS, 4), false, "an unanswered optional does not count");
  s = tick(s, 4, 0, T0 + 1000);
  assert.equal(s.accepted[4], true);
  assert.equal(isRequired(s, ASKS, 4), true);
  const hidden = act(s, { type: "skipOptional", position: 4, now: T0 + 2000 });
  assert.equal(hidden.hidden[4], true);
  assert.equal(isRequired(hidden, ASKS, 4), false, "hidden rows never count");
  assert.equal(tick(hidden, 4, 1, T0 + 3000), hidden);
});

// ---------------------------------------------------------------------------
// Where the flow goes: never upwards by itself

test("nextForward: the first row BELOW that is not hidden and not complete; an unanswered optional counts; never wraps", () => {
  let s = newSession(ASKS, T0);
  assert.equal(nextForward(s, ASKS, 0), 1);
  s = openAt(s, 1, T0);
  s = fill(s, 1, T0 + 1);
  assert.equal(nextForward(s, ASKS, 0), 2, "complete rows are passed over");
  assert.equal(nextForward(s, ASKS, 3), 4, "an unanswered optional row counts (the card asks)");
  s = act(s, { type: "skipOptional", position: 4, now: T0 + 2 });
  assert.equal(nextForward(s, ASKS, 3), 5, "hidden rows are passed over");
  assert.equal(nextForward(s, ASKS, 5), null, "nothing below the last row");
  // Row 0 is unfinished, but the flow never goes back up.
  s = openAt(s, 5, T0 + 3);
  s = fill(s, 5, T0 + 4);
  assert.equal(nextForward(s, ASKS, 5), null);
});

test("leftoverAbove: the first required, unfinished row above; unanswered optionals and hidden rows are not leftovers", () => {
  let s = newSession(ASKS, T0);
  for (const p of [0, 1, 2, 3, 5]) s = fill(openAt(s, p, T0), p, T0 + 1);
  assert.equal(leftoverAbove(s, ASKS, 5), null, "only the optional row 4 is open: not a leftover");
  s = tick(openAt(s, 1, T0 + 2), 1, 0, T0 + 3);
  assert.equal(s.ticks[1], 0);
  assert.equal(leftoverAbove(s, ASKS, 5), 1);
  s = act(s, { type: "acceptOptional", position: 4, now: T0 + 4 });
  s = fill(openAt(s, 1, T0 + 5), 1, T0 + 6);
  assert.equal(leftoverAbove(s, ASKS, 5), 4, "an accepted optional is required");
});

test("Up next variants: next, optional-next, last-done and leftover; only next and last-done count down", () => {
  // next: a required row below.
  let s = fill(newSession(ASKS, T0), 0, T0 + 1);
  assert.deepEqual(upNextView(s, ASKS), { kind: "next", from: 0, target: 1, leftover: null, counts: true });

  // optional-next: the next row below is an unanswered optional.
  s = newSession(ASKS, T0);
  for (const p of [0, 1, 2]) s = fill(openAt(s, p, T0), p, T0 + 1);
  s = fill(openAt(s, 3, T0 + 2), 3, T0 + 3);
  assert.deepEqual(upNextView(s, ASKS), { kind: "optional-next", from: 3, target: 4, leftover: null, counts: false });

  // last-done: nothing below, nothing left above.
  s = newSession(ASKS, T0);
  s = act(s, { type: "skipOptional", position: 4, now: T0 });
  for (const p of [0, 1, 2, 3, 5]) s = fill(openAt(s, p, T0), p, T0 + 1);
  assert.deepEqual(upNextView(s, ASKS), { kind: "last-done", from: 5, target: null, leftover: null, counts: true });

  // leftover: nothing below, but something above is still open.
  s = newSession(ASKS, T0);
  s = act(s, { type: "skipOptional", position: 4, now: T0 });
  for (const p of [0, 2, 3, 5]) s = fill(openAt(s, p, T0), p, T0 + 1);
  assert.deepEqual(upNextView(s, ASKS), { kind: "leftover", from: 5, target: null, leftover: 1, counts: false });

  // No card when the row with it is not the open one.
  assert.equal(upNextView(openAt(s, 1, T0 + 2), ASKS), null);
});

test("the countdown: 5 s, then due; a hold stops it for good but the card stays; optional-next and leftover never count", () => {
  assert.equal(UP_NEXT_MS, 5000);
  assert.equal(DOUBLE_TAP_MS, 600);
  let s = fill(newSession(ASKS, T0), 0, T0);
  assert.equal(upNextFraction(s, ASKS, T0 + 2500), 0.5);
  assert.equal(upNextDue(s, ASKS, T0 + 4999), false);
  assert.equal(upNextDue(s, ASKS, T0 + 5000), true);
  assert.equal(upNextFraction(s, ASKS, T0 + 9000), 1);

  const held = act(s, { type: "hold", now: T0 + 1000 });
  assert.equal(held.upNext.held, true);
  assert.equal(upNextDue(held, ASKS, T0 + 60_000), false, "held for good");
  assert.equal(upNextFraction(held, ASKS, T0 + 3000), 0, "a held card does not fill");
  assert.equal(upNextView(held, ASKS).kind, "next", "the card and its button stay");
  assert.equal(act(held, { type: "hold", now: T0 + 2000 }), held, "holding twice changes nothing");
  assert.equal(act(newSession(ASKS, T0), { type: "hold", now: T0 }).upNext, null);

  // optional-next never counts down.
  s = newSession(ASKS, T0);
  for (const p of [0, 1, 2]) s = fill(openAt(s, p, T0), p, T0);
  s = fill(openAt(s, 3, T0), 3, T0);
  assert.equal(upNextDue(s, ASKS, T0 + 60_000), false);
  assert.equal(upNextFraction(s, ASKS, T0 + 2500), 0);
});

test("next: opens the next row below and drops the card; at the end it finishes", () => {
  let s = fill(newSession(ASKS, T0), 0, T0 + 1000);
  s = act(s, { type: "next", now: T0 + 6000 });
  assert.equal(s.open, 1);
  assert.equal(s.upNext, null);
  assert.equal(s.finishedAt, null);

  // last-done: next finishes.
  s = newSession(ASKS, T0);
  s = act(s, { type: "skipOptional", position: 4, now: T0 });
  for (const p of [0, 1, 2, 3, 5]) s = fill(openAt(s, p, T0), p, T0 + MIN);
  s = act(s, { type: "next", now: T0 + 2 * MIN });
  assert.equal(s.finishedAt, T0 + 2 * MIN);
  assert.equal(workoutStep(s, { type: "tick", position: 0, box: 0, now: T0 + 3 * MIN }, ASKS), s, "a finished session takes no more actions");

  // Without a card or an open row: nothing.
  const idle = openAt(newSession(ASKS, T0), null, T0);
  assert.equal(act(idle, { type: "next", now: T0 + 1 }), idle);
});

test("Skip today from the card hides the optional row and restarts the countdown on the next one", () => {
  let s = newSession(ASKS, T0);
  for (const p of [0, 1, 2]) s = fill(openAt(s, p, T0), p, T0);
  s = fill(openAt(s, 3, T0), 3, T0 + 1000);
  assert.equal(upNextView(s, ASKS).kind, "optional-next");
  s = act(s, { type: "skipOptional", position: 4, now: T0 + 3000 });
  assert.equal(s.hidden[4], true);
  assert.equal(s.open, 3, "the card stays in its row");
  assert.deepEqual(s.upNext, { from: 3, startedAt: T0 + 3000, held: false });
  assert.deepEqual(upNextView(s, ASKS), { kind: "next", from: 3, target: 5, leftover: null, counts: true });
  // Undo brings it back.
  const undone = act(s, { type: "unhide", position: 4, now: T0 + 4000 });
  assert.equal(undone.hidden[4], false);
  assert.equal(upNextView(undone, ASKS).kind, "optional-next");
});

test("Skip today from the optional row itself: hidden, the next row below opens (or none)", () => {
  let s = openAt(newSession(ASKS, T0), 4, T0);
  s = act(s, { type: "skipOptional", position: 4, now: T0 + 1 });
  assert.equal(s.hidden[4], true);
  assert.equal(s.open, 5);
  assert.equal(s.upNext, null);
  // The last row optional: nothing below, the row just closes.
  const asks = [exerciseAsk({ name: "A", sets: 1, reps: "10", instructions: null }), exerciseAsk({ name: "B", sets: 1, reps: "10", instructions: "Optional" })];
  let t = workoutStep(newSession(asks, T0), { type: "open", position: 1, now: T0 }, asks);
  t = workoutStep(t, { type: "skipOptional", position: 1, now: T0 + 1 }, asks);
  assert.equal(t.open, null);
  // A required row can't be skipped.
  assert.equal(act(s, { type: "skipOptional", position: 0, now: T0 + 2 }), s);
});

test("Do it: the optional row is accepted, opened, and then counts as required", () => {
  let s = newSession(ASKS, T0);
  for (const p of [0, 1, 2]) s = fill(openAt(s, p, T0), p, T0);
  s = fill(openAt(s, 3, T0), 3, T0);
  s = act(s, { type: "acceptOptional", position: 4, now: T0 + 1 });
  assert.equal(s.accepted[4], true);
  assert.equal(s.open, 4);
  assert.equal(s.upNext, null);
  assert.equal(isRequired(s, ASKS, 4), true);
});

test("open by hand: the card goes when another row opens; closing every row is allowed", () => {
  let s = fill(newSession(ASKS, T0), 0, T0);
  assert.ok(s.upNext);
  s = openAt(s, 3, T0 + 1);
  assert.equal(s.open, 3);
  assert.equal(s.upNext, null);
  s = openAt(s, null, T0 + 2);
  assert.equal(s.open, null);
  assert.equal(currentPosition(s, ASKS), 1, "the strip's button opens the first unfinished required row");
  assert.equal(currentPosition(openAt(s, 5, T0 + 3), ASKS), 5, "an open row is the current one");
  assert.equal(act(s, { type: "open", position: 99, now: T0 }), s, "out of range: ignored");
});

test("currentPosition: falls back to an unanswered optional, then null when everything is done", () => {
  let s = newSession(ASKS, T0);
  for (const p of [0, 1, 2, 3, 5]) s = fill(openAt(s, p, T0), p, T0);
  s = openAt(s, null, T0);
  assert.equal(currentPosition(s, ASKS), 4);
  s = act(s, { type: "skipOptional", position: 4, now: T0 });
  assert.equal(currentPosition(s, ASKS), null);
});

test("the flow never moves upwards by itself: a whole day ticked in order ends with last-done, never on an earlier row", () => {
  let s = newSession(ASKS, T0);
  let now = T0;
  const opened = [s.open];
  while (s.finishedAt === null) {
    const p = s.open;
    s = fill(s, p, (now += MIN));
    const view = upNextView(s, ASKS);
    if (view.kind === "optional-next") s = act(s, { type: "skipOptional", position: view.target, now: (now += 1000) });
    assert.ok(upNextDue(s, ASKS, now + UP_NEXT_MS));
    s = act(s, { type: "next", now: now + UP_NEXT_MS });
    if (s.finishedAt === null) {
      assert.ok(s.open > p, `moved from ${p} to ${s.open}: never upwards`);
      opened.push(s.open);
    }
  }
  assert.deepEqual(opened, [0, 1, 2, 3, 5]);
});

// ---------------------------------------------------------------------------
// The ring timer

test("timer 30-45 sec each side: down to 30 (auto tick), extra time up to 45 (stops by itself), armed for the other side, then complete", () => {
  let s = openAt(newSession(ASKS, T0), 2, T0);
  assert.deepEqual(timerState(s, ASKS, 2, T0), { phase: "idle", remainingMs: 30_000, extraMs: 0, fraction: 0 });
  s = act(s, { type: "ring", position: 2, now: T0 + 1000 });
  assert.deepEqual(s.timer, { position: 2, baseMs: 0, since: T0 + 1000, targetTicked: false });
  assert.deepEqual(timedUnit(s, ASKS, 2), { side: 0, set: 1 });

  s = act(s, { type: "clock", now: T0 + 11_000 });
  assert.equal(s.ticks[2], 0);
  assert.deepEqual(timerState(s, ASKS, 2, T0 + 11_000), { phase: "running", remainingMs: 20_000, extraMs: 0, fraction: 1 / 3 });

  s = act(s, { type: "clock", now: T0 + 31_250 });
  assert.equal(s.ticks[2], 1, "the lower bound ticks one unit by itself");
  assert.equal(s.lastTickAt, T0 + 31_000, "at the exact moment the lower bound was reached");
  assert.equal(s.timer.targetTicked, true);
  assert.deepEqual(timerState(s, ASKS, 2, T0 + 36_000), { phase: "extra", remainingMs: 0, extraMs: 5000, fraction: 1 });
  assert.deepEqual(timedUnit(s, ASKS, 2), { side: 0, set: 1 }, "still the first side while its extra time runs");

  s = act(s, { type: "clock", now: T0 + 46_000 });
  assert.equal(s.timer, null, "stops by itself at the upper bound");
  assert.equal(s.ticks[2], 1, "the stop never ticks twice");
  assert.equal(s.upNext, null, "one side left: armed, no card");
  assert.deepEqual(timerState(s, ASKS, 2, T0 + 46_000), { phase: "idle", remainingMs: 30_000, extraMs: 0, fraction: 0 });
  assert.deepEqual(timedUnit(s, ASKS, 2), { side: 1, set: 1 });

  // Other side: a tap during the extra time stops it, and the row is complete.
  s = act(s, { type: "ring", position: 2, now: T0 + 50_000 });
  s = act(s, { type: "clock", now: T0 + 80_000 });
  assert.equal(s.ticks[2], 2);
  s = act(s, { type: "ring", position: 2, now: T0 + 82_000 });
  assert.equal(s.timer, null);
  assert.deepEqual(s.upNext, { from: 2, startedAt: T0 + 82_000, held: false });
  assert.equal(timerState(s, ASKS, 2, T0 + 82_000).phase, "done");
  assert.equal(act(s, { type: "ring", position: 2, now: T0 + 83_000 }), s, "a complete row's ring does nothing");
});

test("timer: pause and resume while counting down; a fixed time has no extra time", () => {
  let s = openAt(newSession(ASKS, T0), 2, T0);
  s = act(s, { type: "ring", position: 2, now: T0 });
  s = act(s, { type: "ring", position: 2, now: T0 + 10_000 });
  assert.deepEqual(s.timer, { position: 2, baseMs: 10_000, since: null, targetTicked: false });
  assert.equal(timerState(s, ASKS, 2, T0 + 99_000).phase, "paused");
  assert.equal(timerState(s, ASKS, 2, T0 + 99_000).remainingMs, 20_000);
  assert.equal(act(s, { type: "clock", now: T0 + 999_000 }), s, "a paused timer does not move");
  s = act(s, { type: "ring", position: 2, now: T0 + 100_000 });
  s = act(s, { type: "clock", now: T0 + 120_000 });
  assert.equal(s.ticks[2], 1);
  assert.equal(s.lastTickAt, T0 + 120_000);

  const asks = [exerciseAsk({ name: "Hip Flexor", sets: null, reps: "20 sec each side", instructions: null }), exerciseAsk({ name: "Breathing", sets: 1, reps: "3 min", instructions: null })];
  let f = workoutStep(newSession(asks, T0), { type: "ring", position: 0, now: T0 }, asks);
  f = workoutStep(f, { type: "clock", now: T0 + 20_000 }, asks);
  assert.equal(f.ticks[0], 1);
  assert.equal(f.timer, null, "20 sec: ticks and stops at once (no extra time)");
  f = workoutStep(f, { type: "ring", position: 0, now: T0 + 30_000 }, asks);
  f = workoutStep(f, { type: "clock", now: T0 + 50_000 }, asks);
  assert.equal(f.ticks[0], 2);
  assert.equal(f.upNext.from, 0);
  let b = workoutStep(f, { type: "next", now: T0 + 51_000 }, asks);
  assert.equal(b.open, 1);
  b = workoutStep(b, { type: "ring", position: 1, now: T0 + 60_000 }, asks);
  b = workoutStep(b, { type: "clock", now: T0 + 60_000 + 179_999 }, asks);
  assert.equal(b.ticks[1], 0);
  b = workoutStep(b, { type: "clock", now: T0 + 60_000 + 180_000 }, asks);
  assert.equal(b.ticks[1], 1);
  assert.equal(b.timer, null);
});

test("timer after a locked phone: far past the upper bound it ticks once and stops; every action settles the clock first", () => {
  let s = openAt(newSession(ASKS, T0), 2, T0);
  s = act(s, { type: "ring", position: 2, now: T0 });
  s = act(s, { type: "clock", now: T0 + 10 * MIN });
  assert.equal(s.ticks[2], 1);
  assert.equal(s.timer, null);
  assert.equal(s.lastTickAt, T0 + 30_000);

  // A tap on the ring just after the lower bound, before any clock action: the tick lands first, the tap stops it.
  let r = openAt(newSession(ASKS, T0), 2, T0);
  r = act(r, { type: "ring", position: 2, now: T0 });
  r = act(r, { type: "ring", position: 2, now: T0 + 33_000 });
  assert.equal(r.ticks[2], 1);
  assert.equal(r.timer, null);
});

test("timer and the boxes: a tick by hand clears the row's timer; opening another row pauses a countdown and stops extra time", () => {
  let s = openAt(newSession(ASKS, T0), 2, T0);
  s = act(s, { type: "ring", position: 2, now: T0 });
  s = tick(s, 2, 0, T0 + 5000);
  assert.equal(s.ticks[2], 1);
  assert.equal(s.timer, null, "the box is the by-hand path");

  s = act(s, { type: "ring", position: 2, now: T0 + 6000 });
  s = openAt(s, 3, T0 + 16_000);
  assert.deepEqual(s.timer, { position: 2, baseMs: 10_000, since: null, targetTicked: false }, "paused while away");
  s = openAt(s, 2, T0 + 20_000);
  s = act(s, { type: "ring", position: 2, now: T0 + 21_000 });
  s = act(s, { type: "clock", now: T0 + 41_000 });
  assert.equal(s.ticks[2], 2);
  assert.equal(s.timer.targetTicked, true);
  s = openAt(s, 3, T0 + 42_000);
  assert.equal(s.timer, null, "extra time stops when the row is left");
  assert.equal(s.upNext, null, "and no card shows for a row that is not open");
});

test("timer sets x sides: 3 sets of 20 sec each side is six units; the side and set follow the ticks", () => {
  const asks = [exerciseAsk({ name: "Side Plank", sets: 3, reps: "20 sec each side", instructions: null })];
  let s = newSession(asks, T0);
  const seen = [];
  for (let u = 0; u < 6; u++) {
    seen.push(timedUnit(s, asks, 0));
    s = workoutStep(s, { type: "ring", position: 0, now: T0 + u * 60_000 }, asks);
    s = workoutStep(s, { type: "clock", now: T0 + u * 60_000 + 20_000 }, asks);
  }
  assert.deepEqual(seen, [
    { side: 0, set: 1 }, { side: 1, set: 1 }, { side: 0, set: 2 }, { side: 1, set: 2 }, { side: 0, set: 3 }, { side: 1, set: 3 },
  ]);
  assert.equal(s.ticks[0], 6);
  assert.equal(isComplete(s, asks, 0), true);
});

// ---------------------------------------------------------------------------
// Progress and finishing

test("progress: ticked units of the required rows over all their units; hidden and unanswered optionals left out", () => {
  let s = newSession(ASKS, T0);
  // required units: 3 + 1 + 2 + 1 + 1 = 8
  assert.equal(progressFraction(s, ASKS), 0);
  s = tick(s, 0, 1, T0);
  assert.equal(progressFraction(s, ASKS), 2 / 8);
  s = act(s, { type: "acceptOptional", position: 4, now: T0 });
  assert.equal(progressFraction(s, ASKS), 2 / 11);
  s = act(s, { type: "skipOptional", position: 4, now: T0 });
  assert.equal(progressFraction(s, ASKS), 2 / 8);
  assert.equal(allRequiredTicked(s, ASKS), false);
  for (const p of [0, 1, 2, 3, 5]) s = fill(openAt(s, p, T0), p, T0);
  assert.equal(progressFraction(s, ASKS), 1);
  assert.equal(allRequiredTicked(s, ASKS), true);
});

test("elapsedMinutes: whole minutes since Start, at least one", () => {
  const s = newSession(ASKS, T0);
  assert.equal(elapsedMinutes(s, T0), 1);
  assert.equal(elapsedMinutes(s, T0 + 24 * MIN + 20_000), 24);
  assert.equal(elapsedMinutes(s, T0 + 24 * MIN + 40_000), 25);
});

test("finishEntry: minutes from Start to the last tick, done / total of the required rows, the names left out", () => {
  const meta = { dayNumber: 2, dayTitle: "Lower body" };
  let s = newSession(ASKS, T0);
  assert.equal(finishEntry(s, ASKS, meta, T0 + MIN), null, "zero ticks: no entry");
  s = act(s, { type: "skipOptional", position: 4, now: T0 });
  s = tick(openAt(s, 1, T0), 1, 0, T0 + 10 * MIN);
  s = tick(s, 1, 0, T0 + 11 * MIN); // ticked, then unticked again
  for (const p of [0, 2, 3]) s = fill(openAt(s, p, T0 + 12 * MIN), p, T0 + 40 * MIN + 31_000);
  const entry = finishEntry(s, ASKS, meta, T0 + 50 * MIN);
  assert.deepEqual(entry, {
    dayNumber: 2,
    dayTitle: "Lower body",
    finishedAt: T0 + 50 * MIN,
    minutes: 41,
    done: 3,
    total: 5,
    leftOut: ["Isometric Neck Rotation", "Leg Curl"],
  });
  // An accepted optional counts; minutes never below one.
  let t = newSession(ASKS, T0);
  t = tick(openAt(t, 4, T0), 4, 0, T0 + 10_000);
  const quick = finishEntry(t, ASKS, meta, T0 + 20_000);
  assert.equal(quick.minutes, 1);
  assert.equal(quick.total, 6);
  assert.deepEqual(quick.leftOut, ["Mini-Band Clamshell", "Isometric Neck Rotation", "Hip Flexor Stretch", "Wall Jefferson Curl", "Seated Cable Row", "Leg Curl"]);

  // Ticked, then everything unticked again: no entry.
  let u = tick(newSession(ASKS, T0), 0, 0, T0 + 1000);
  u = tick(u, 0, 0, T0 + 2000);
  assert.equal(finishEntry(u, ASKS, meta, T0 + 3000), null);
});

test("finish: the strip's Finish sets finishedAt; the single-exercise day writes an entry without minutes", () => {
  const s = act(tick(newSession(ASKS, T0), 0, 0, T0 + MIN), { type: "finish", now: T0 + 2 * MIN });
  assert.equal(s.finishedAt, T0 + 2 * MIN);
  assert.deepEqual(singleDoneEntry({ dayNumber: 3, dayTitle: "Daily Physiotherapy Routine" }, T0), {
    dayNumber: 3,
    dayTitle: "Daily Physiotherapy Routine",
    finishedAt: T0,
    minutes: null,
    done: 1,
    total: 1,
    leftOut: [],
  });
});

test("auto-close: a workout whose last tick is more than 12 h old is stale", () => {
  assert.equal(WORKOUT_AUTO_CLOSE_MS, 12 * 60 * MIN);
  const s = tick(newSession(ASKS, T0), 0, 0, T0 + MIN);
  assert.equal(isStale(s, T0 + MIN + WORKOUT_AUTO_CLOSE_MS), false);
  assert.equal(isStale(s, T0 + MIN + WORKOUT_AUTO_CLOSE_MS + 1), true);
  assert.equal(isStale(newSession(ASKS, T0), T0 + WORKOUT_AUTO_CLOSE_MS + 1), true, "no ticks: measured from Start");
});

// ---------------------------------------------------------------------------
// The log and storage

const entry = (n, dayNumber = 1, extra = {}) => ({
  dayNumber,
  dayTitle: `Day ${dayNumber}`,
  finishedAt: T0 + n * MIN,
  minutes: 30,
  done: 5,
  total: 6,
  leftOut: ["Leg Curl"],
  ...extra,
});

test("log: newest first, at most 30; the last entry per day; one entry can be taken back", () => {
  assert.equal(WORKOUT_LOG_MAX, 30);
  let log = [];
  for (let n = 0; n < 35; n++) log = addLogEntry(log, entry(n, (n % 3) + 1));
  assert.equal(log.length, 30);
  assert.equal(log[0].finishedAt, T0 + 34 * MIN);
  assert.equal(log[29].finishedAt, T0 + 5 * MIN);
  assert.equal(lastEntryFor(log, 1).finishedAt, T0 + 33 * MIN);
  assert.equal(lastEntryFor(log, 9), null);
  const removed = removeLogEntry(log, log[0]);
  assert.equal(removed.length, 29);
  assert.equal(removed[0].finishedAt, T0 + 33 * MIN);
  // An auto-closed old workout (finished at its last tick) lands below newer entries.
  const late = addLogEntry(log, entry(20, 2));
  assert.equal(late[0].finishedAt, T0 + 34 * MIN);
  assert.equal(late.findIndex((e) => e.finishedAt === T0 + 20 * MIN && e.dayNumber === 2), 14);
});

test("log storage: a round trip keeps the entries exactly; broken data and broken entries are dropped", () => {
  const log = [entry(2, 1), entry(1, 2, { minutes: null, leftOut: [] })];
  assert.deepEqual(parseLog(serializeLog(log)), log);
  assert.deepEqual(Object.keys(JSON.parse(serializeLog(log))[0]).sort(), ["dayNumber", "dayTitle", "done", "finishedAt", "leftOut", "minutes", "total"]);
  assert.deepEqual(parseLog(null), []);
  assert.deepEqual(parseLog("{nope"), []);
  assert.deepEqual(parseLog('{"a":1}'), []);
  const mixed = JSON.stringify([entry(3), { dayNumber: "x" }, { ...entry(2), leftOut: [1] }, { ...entry(1), minutes: -4 }, entry(0)]);
  assert.deepEqual(parseLog(mixed), [entry(3), entry(0)]);
});

test("storage keys: v2 sessions per day, one v1 log per scope; the v1 prefix is legacy", () => {
  assert.equal(workoutStorageKey("prog-1", 2), "twa-workout:v2:prog-1:2");
  assert.equal(workoutLogKey("prog-1"), "twa-workout-log:v1:prog-1");
  assert.equal(LEGACY_WORKOUT_PREFIX, "twa-workout:v1:");
  assert.ok(!workoutStorageKey("p", 1).startsWith(LEGACY_WORKOUT_PREFIX));
  const fp = dayFingerprint(DAY.map((d) => d.name));
  assert.match(fp, /^6-[0-9a-f]{8}$/);
  assert.notEqual(fp, dayFingerprint(DAY.map((d) => d.name).reverse()));
});

test("session storage: a round trip restores ticks, hidden, accepted, the open row and the timer; the card comes back held", () => {
  const fp = dayFingerprint(DAY.map((d) => d.name));
  let s = newSession(ASKS, T0);
  s = fill(s, 0, T0 + MIN);
  s = act(s, { type: "skipOptional", position: 4, now: T0 + MIN });
  s = act(s, { type: "next", now: T0 + 2 * MIN });
  s = act(s, { type: "unhide", position: 4, now: T0 + 3 * MIN });
  s = act(s, { type: "acceptOptional", position: 4, now: T0 + 3 * MIN });
  assert.equal(s.accepted[4], true);
  s = openAt(s, 2, T0 + 4 * MIN);
  s = act(s, { type: "ring", position: 2, now: T0 + 5 * MIN });
  const back = parseStoredSession(serializeSession(s, fp), fp, ASKS);
  assert.deepEqual(back, s);

  const withCard = fill(openAt(s, 1, T0 + 6 * MIN), 1, T0 + 7 * MIN);
  assert.equal(withCard.upNext.held, false);
  const restored = parseStoredSession(serializeSession(withCard, fp), fp, ASKS);
  assert.deepEqual(restored.upNext, { ...withCard.upNext, held: true }, "a reload never moves on by itself");
});

test("session storage: another version, another day, a broken shape or a finished session gives null; ticks are clamped to the units", () => {
  const fp = dayFingerprint(DAY.map((d) => d.name));
  const s = fill(newSession(ASKS, T0), 0, T0 + MIN);
  const raw = serializeSession(s, fp);
  assert.equal(parseStoredSession(raw, dayFingerprint(["Other"]), ASKS), null);
  assert.equal(parseStoredSession(null, fp, ASKS), null);
  assert.equal(parseStoredSession("{oops", fp, ASKS), null);
  assert.equal(parseStoredSession(JSON.stringify({ ...JSON.parse(raw), v: 1 }), fp, ASKS), null);
  assert.equal(parseStoredSession(JSON.stringify({ ...JSON.parse(raw), ticks: [1, 2] }), fp, ASKS), null);
  assert.equal(parseStoredSession(JSON.stringify({ ...JSON.parse(raw), open: 17 }), fp, ASKS), null);
  assert.equal(parseStoredSession(JSON.stringify({ ...JSON.parse(raw), finishedAt: T0 }), fp, ASKS), null);
  // Alişan lowered the sets from 3 to 2 since: the ticks fit the new units.
  const fewer = ASKS.map((a, i) => (i === 0 ? exerciseAsk({ ...DAY[0], sets: 2 }) : a));
  assert.equal(parseStoredSession(raw, fp, fewer).ticks[0], 2);
  // A timer on a row that is no longer timed is dropped.
  const timed = act(openAt(s, 2, T0), { type: "ring", position: 2, now: T0 });
  const untimed = ASKS.map((a, i) => (i === 2 ? exerciseAsk({ ...DAY[2], reps: "10" }) : a));
  assert.equal(parseStoredSession(serializeSession(timed, fp), fp, untimed).timer, null);
  // The stored value holds positions only, never ids or names.
  assert.doesNotMatch(raw, /Clamshell|"id"/);
});
