/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The workout deck's logic (src/lib/workout.ts): what one exercise asks for
// (units = sets x sides), ticking and undoing, skipping, where "next" leads,
// the timer with its 5 s to get ready, the stopwatch, the record of a finished
// workout, the 12 h auto-close, the log and the localStorage formats. Pure:
// every action carries its own `now`.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  exerciseAsk,
  workoutCoaching,
  pageCoaching,
  newSession,
  workoutStep,
  isRequired,
  isComplete,
  isSettled,
  isStarted,
  isStale,
  hasTicks,
  notTicked,
  nextPosition,
  stopwatchMs,
  workoutSeconds,
  timerView,
  currentUnit,
  tickLayout,
  finishEntry,
  addLogEntry,
  serializeLog,
  parseLog,
  workoutStorageKey,
  workoutLogKey,
  LEGACY_WORKOUT_PREFIX,
  dayFingerprint,
  serializeSession,
  parseStoredSession,
  PREP_MS,
  FORGOTTEN_MS,
  WORKOUT_AUTO_CLOSE_MS,
  WORKOUT_LOG_MAX,
} = require("../src/lib/workout.ts");
const W = require("../src/lib/workout.ts");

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
const act = (s, action, asks = ASKS) => workoutStep(s, action, asks);
const tick = (s, position, now, asks) => act(s, { type: "tick", position, now }, asks);
const fill = (s, position, now, asks = ASKS) => {
  let out = s;
  while (!isComplete(out, asks, position)) out = tick(out, position, now, asks);
  return out;
};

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

test("a row with neither sets nor reps takes the dose its text states clearly; any dose of its own wins", () => {
  const text = "Sets × Reps: 2 × 15\n\nCues\n- Slow";
  const row = exerciseAsk({ name: "Nerve Slider", sets: null, reps: null, instructions: text });
  assert.deepEqual([row.sets, row.units, row.kind, row.amount], [2, 2, "reps", "15"]);
  for (const own of [{ sets: 4, reps: null }, { sets: null, reps: "8" }]) {
    const ask = exerciseAsk({ name: "x", ...own, instructions: text });
    assert.notEqual(ask.amount, "15", JSON.stringify(own));
  }
  const vague = exerciseAsk({ name: "x", sets: null, reps: "  ", instructions: "Sets x Reps: as you like" });
  assert.deepEqual([vague.kind, vague.units], ["free", 1]);
});

test("the record key: the library id, else the name without case, accents of the keyboard or spaces", () => {
  const { exerciseKey } = require("../src/lib/exercise-key.ts");
  assert.equal(exerciseKey("lib-1", "Cat-Cow"), "lib-1");
  assert.equal(exerciseKey(null, "  Child’s   Pose "), "child's pose");
  assert.equal(exerciseKey(null, "CHILD'S POSE"), exerciseKey(undefined, "Child’s Pose"));
  assert.equal(exerciseKey(null, "KALÇA AÇIŞ İki"), exerciseKey(null, "Kalça açış iki"));
  assert.equal(exerciseAsk({ name: "Row", sets: 1, reps: "8", instructions: null, libraryId: "lib-9" }).key, "lib-9");
});

test("pageCoaching: the first three cues on the page, everything behind All steps; no cue list = the whole text", () => {
  const long = pageCoaching("Goal: Open the hips.\n\nCues\n- one\n- two\n- three\n- four\n\nImportant: Stop if it hurts.");
  assert.equal(long.goal.length, 1);
  assert.equal(long.shown.length, 1);
  assert.match(JSON.stringify(long.shown), /one.*two.*three/);
  assert.doesNotMatch(JSON.stringify(long.shown), /four|Stop if/);
  assert.equal(long.more, true);
  assert.match(JSON.stringify(long.all), /four.*Stop if/);

  const short = pageCoaching("Cues\n- one\n- two");
  assert.equal(short.more, false, "nothing left to show");
  const plain = pageCoaching("Lie on your back and breathe.");
  assert.equal(plain.more, false);
  assert.deepEqual(plain.shown, plain.all, "no cue list: what Alişan wrote, whole");
  assert.deepEqual(pageCoaching(null), { goal: [], tempo: null, shown: [], more: false, all: [] });
});

test("tickLayout: one unit, sets, sides, sets x sides", () => {
  const layout = (sets, reps) => tickLayout(exerciseAsk({ name: "x", sets, reps, instructions: null }));
  assert.equal(layout(1, "8"), "single");
  assert.equal(layout(3, "8 each side"), "sets");
  assert.equal(layout(1, "30 sec each side"), "sides");
  assert.equal(layout(2, "30 sec each side"), "set-sides");
});

// ---------------------------------------------------------------------------
// Ticking

test("a new session: nothing started, nothing ticked, the first exercise", () => {
  const s = newSession(ASKS);
  assert.deepEqual(s, {
    id: null,
    startedAt: null,
    baseMs: 0,
    since: null,
    lastTickAt: null,
    changedAt: null,
    ticks: [0, 0, 0, 0, 0, 0],
    skipped: [false, false, false, false, false, false],
    at: 0,
    timer: null,
    asked: false,
    finishedAt: null,
  });
  assert.equal(isStarted(s), false);
  assert.equal(newSession(ASKS, 99).at, 5, "never outside the day");
  assert.equal(newSession([]).at, 0);
});

test("a tap is one set; the first one starts the stopwatch; a full exercise takes no more", () => {
  let s = tick(newSession(ASKS), 0, T0);
  assert.deepEqual([s.ticks[0], s.startedAt, s.since, s.lastTickAt], [1, T0, T0, T0]);
  s = tick(tick(s, 0, T0 + 1000), 0, T0 + 2000);
  assert.equal(isComplete(s, ASKS, 0), true);
  assert.equal(tick(s, 0, T0 + 3000), s, "the same object: nothing changed");
  assert.equal(s.at, 0, "nothing moves by itself");
  assert.equal(tick(s, 99, T0), s);
  assert.equal(tick(s, -1, T0), s);
});

test("undo takes one set back, or a skipped exercise; the list's check ticks or clears a whole one", () => {
  let s = tick(tick(newSession(ASKS), 0, T0), 0, T0 + 1);
  s = act(s, { type: "undo", position: 0, now: T0 + 2 });
  assert.equal(s.ticks[0], 1);
  s = act(s, { type: "undo", position: 0, now: T0 + 3 });
  assert.equal(act(s, { type: "undo", position: 0, now: T0 + 4 }), s, "nothing left to undo");

  const all = act(newSession(ASKS), { type: "setAll", position: 2, done: true, now: T0 });
  assert.equal(all.ticks[2], 2);
  assert.equal(all.startedAt, T0, "a check in the list starts the stopwatch too");
  assert.equal(act(all, { type: "setAll", position: 2, done: true, now: T0 }), all);
  assert.equal(act(all, { type: "setAll", position: 2, done: false, now: T0 }).ticks[2], 0);
});

test("skip: only an optional exercise with sets left; skipped is not missing, and a tick brings it back", () => {
  const s0 = newSession(ASKS);
  assert.equal(act(s0, { type: "skip", position: 0, now: T0 }), s0, "a required one can't be skipped");
  const s = act(s0, { type: "skip", position: 4, now: T0 });
  assert.equal(s.skipped[4], true);
  assert.equal(isStarted(s), false, "skipping is not training");
  assert.equal(isSettled(s, ASKS, 4), true);
  assert.equal(notTicked(s, ASKS).includes(4), false);
  assert.equal(act(s, { type: "undo", position: 4, now: T0 }).skipped[4], false);
  const back = tick(s, 4, T0);
  assert.deepEqual([back.skipped[4], back.ticks[4]], [false, 1]);
  assert.equal(act(fill(s0, 4, T0), { type: "skip", position: 4, now: T0 }).skipped[4], false, "done is done");
});

test("next: the first open one below, an optional too; then the required ones above; then nothing", () => {
  const s0 = newSession(ASKS);
  assert.equal(nextPosition(s0, ASKS, 0), 1);
  assert.equal(nextPosition(fill(s0, 1, T0), ASKS, 0), 2, "a finished one is passed over");
  assert.equal(nextPosition(s0, ASKS, 3), 4, "an optional one is offered");
  assert.equal(nextPosition(act(s0, { type: "skip", position: 4, now: T0 }), ASKS, 3), 5, "a skipped one is not");
  assert.equal(nextPosition(s0, ASKS, 5), 0, "at the end: back to what was left out above");
  let s = s0;
  for (const i of [0, 1, 2, 3, 5]) s = fill(s, i, T0);
  assert.equal(nextPosition(s, ASKS, 5), null, "an untouched optional above never holds up Finish");
  assert.deepEqual(notTicked(s, ASKS), []);
});

test("an exercise Alişan skipped: stays in the day, takes no ticks, is never missing and never next", () => {
  const asks = [...DAY.slice(0, 2), { ...DAY[5], off: true }, DAY[3]].map(exerciseAsk);
  const s0 = newSession(asks);
  assert.equal(isRequired(asks, 2), false);
  assert.equal(tick(s0, 2, T0, asks), s0);
  assert.equal(act(s0, { type: "setAll", position: 2, done: true, now: T0 }, asks), s0);
  assert.equal(nextPosition(s0, asks, 1), 3);
  assert.deepEqual(notTicked(s0, asks), [0, 1, 3]);
  const entry = finishEntry(tick(s0, 0, T0, asks), asks, { id: "a", dayNumber: 1, dayTitle: "x" }, T0);
  assert.equal(entry.exercises[2].state, "off");
  assert.equal(entry.total, 3);
});

// ---------------------------------------------------------------------------
// The stopwatch

test("stopwatch: starts on a tap, pauses, goes on; a tick while it is paused carries it on", () => {
  let s = act(newSession(ASKS), { type: "stopwatch", now: T0 });
  assert.equal(stopwatchMs(s, T0 + 5000), 5000);
  s = act(s, { type: "stopwatch", now: T0 + 5000 });
  assert.equal(s.since, null);
  assert.equal(stopwatchMs(s, T0 + 60_000), 5000, "paused");
  assert.equal(isStarted(s), true);
  s = tick(s, 0, T0 + 60_000);
  assert.equal(stopwatchMs(s, T0 + 61_000), 6000);
  assert.equal(s.startedAt, T0, "still the first start");
});

test("the time of a finished workout: until Finish, but only until the last tick when the phone was forgotten", () => {
  let s = tick(newSession(ASKS), 0, T0);
  s = tick(s, 0, T0 + 20 * MIN);
  assert.equal(workoutSeconds(s, T0 + 25 * MIN), 25 * 60);
  assert.equal(workoutSeconds(s, T0 + 20 * MIN + FORGOTTEN_MS + 1), 20 * 60, "forgotten");
  assert.equal(workoutSeconds(tick(newSession(ASKS), 0, T0), T0), 1, "never zero");
});

// ---------------------------------------------------------------------------
// The timer

const timer = (s, position, now, asks) => act(s, { type: "timer", position, now }, asks);
const clock = (s, now, asks) => act(s, { type: "clock", now }, asks);

test("timer: 5 seconds to get ready, then the count; both sides by themselves, then done", () => {
  let s = timer(newSession(ASKS, 2), 2, T0);
  assert.equal(s.startedAt, T0);
  assert.equal(timerView(s, ASKS, 2, T0 + 1000).phase, "prep");
  assert.equal(timerView(s, ASKS, 2, T0 + 1000).leftMs, 4000);
  assert.deepEqual(currentUnit(s, ASKS, 2), { side: 0, set: 1 });

  s = clock(s, T0 + PREP_MS + 200);
  let v = timerView(s, ASKS, 2, T0 + PREP_MS + 10_000);
  assert.deepEqual([v.phase, v.leftMs, v.enough], ["run", 35_000, false]);
  v = timerView(s, ASKS, 2, T0 + PREP_MS + 30_000);
  assert.equal(v.enough, true, "the lower end of 30-45 is reached: Done lights up");

  const leftDone = T0 + PREP_MS + 45_000;
  s = clock(s, leftDone + 100);
  assert.equal(s.ticks[2], 1);
  assert.equal(s.lastTickAt, leftDone, "ticked at the moment it ended");
  assert.equal(timerView(s, ASKS, 2, leftDone + 100).phase, "prep", "the other side gets ready");
  assert.deepEqual(currentUnit(s, ASKS, 2), { side: 1, set: 1 });

  s = clock(clock(s, leftDone + PREP_MS + 10), leftDone + PREP_MS + 45_000);
  assert.equal(isComplete(s, ASKS, 2), true);
  assert.equal(s.timer, null);
  assert.equal(timer(s, 2, leftDone + 99_000), s, "a finished one has no timer any more");
});

test("timer: a tap in the 5 seconds starts at once; then a tap pauses and the next goes on", () => {
  let s = timer(timer(newSession(ASKS), 2, T0), 2, T0 + 2000);
  assert.equal(timerView(s, ASKS, 2, T0 + 3000).phase, "run");
  assert.equal(timerView(s, ASKS, 2, T0 + 3000).leftMs, 44_000);
  s = timer(s, 2, T0 + 12_000);
  assert.deepEqual([timerView(s, ASKS, 2, T0 + 99_000).phase, timerView(s, ASKS, 2, T0 + 99_000).leftMs], ["paused", 35_000]);
  assert.equal(clock(s, T0 + 500_000), s, "paused stays paused");
  s = timer(s, 2, T0 + 600_000);
  assert.equal(timerView(s, ASKS, 2, T0 + 601_000).leftMs, 34_000);
});

test("timer: Done without it ticks one side and stops it; another exercise pauses the count and drops the 5 seconds", () => {
  let s = clock(timer(newSession(ASKS), 2, T0), T0 + PREP_MS + 1000);
  const byHand = tick(s, 2, T0 + PREP_MS + 2000);
  assert.deepEqual([byHand.ticks[2], byHand.timer], [1, null]);

  s = act(s, { type: "go", position: 3, now: T0 + PREP_MS + 3000 });
  assert.equal(s.at, 3);
  assert.deepEqual([s.timer.position, s.timer.since, s.timer.baseMs], [2, null, 3000], "waits, paused");
  const prep = act(timer(newSession(ASKS), 2, T0), { type: "go", position: 0, now: T0 + 1000 });
  assert.equal(act(prep, { type: "go", position: 2, now: T0 + 1000 }).timer?.phase ?? null, prep.timer?.phase ?? null);
  const dropped = act(timer(newSession(ASKS, 2), 2, T0), { type: "go", position: 0, now: T0 + 1000 });
  assert.equal(dropped.timer, null);

  const left = act(clock(timer(newSession(ASKS, 2), 2, T0), T0 + PREP_MS), { type: "leave", now: T0 + PREP_MS + 4000 });
  assert.deepEqual([left.timer.since, left.timer.baseMs, left.at], [null, 4000, 2], "back on the days: paused");
  assert.equal(left.since, T0, "the stopwatch goes on");
});

test("timer after a locked phone: the clock decides, both sides are where they would be with the screen on", () => {
  const SIDE = 45_000;
  const begun = timer(newSession(ASKS), 2, T0);
  const leftDone = T0 + PREP_MS + SIDE;
  // Whatever the page saw in between, the phone ends up at the same place.
  for (const after of [0, 2000, PREP_MS + 1, PREP_MS + 20_000, PREP_MS + SIDE, 20 * MIN]) {
    let seen = begun;
    for (let now = T0; now < leftDone + after; now += 200) seen = clock(seen, now);
    seen = clock(seen, leftDone + after);
    const locked = clock(begun, leftDone + after);
    assert.deepEqual([locked.ticks, locked.timer, locked.lastTickAt, locked.changedAt === null], [seen.ticks, seen.timer, seen.lastTickAt, false], `${after} ms after the left side`);
  }
  const right = clock(begun, leftDone + PREP_MS + 20_000);
  assert.equal(right.ticks[2], 1);
  assert.deepEqual(currentUnit(right, ASKS, 2), { side: 1, set: 1 });
  assert.deepEqual([timerView(right, ASKS, 2, leftDone + PREP_MS + 20_000).phase, timerView(right, ASKS, 2, leftDone + PREP_MS + 20_000).leftMs], ["run", 25_000]);
  const late = clock(begun, T0 + 20 * MIN);
  assert.deepEqual([late.ticks[2], late.timer, late.lastTickAt], [2, null, leftDone + PREP_MS + SIDE], "ticked at the moment it ended, not when the phone was unlocked");
});

test("a second set never starts by itself, also after a locked phone", () => {
  const asks = [exerciseAsk({ name: "Side Plank", sets: 2, reps: "20 sec each side", instructions: null })];
  const late = clock(timer(newSession(asks), 0, T0, asks), T0 + 20 * MIN, asks);
  assert.deepEqual([late.ticks[0], late.timer], [2, null], "one set, both sides");
});

test('"did you do the ones before this too?" is kept with the workout, and is no change of its own', () => {
  const s = tick(newSession(ASKS), 1, T0);
  assert.equal(s.asked, false);
  const asked = act(s, { type: "asked", asked: true, now: T0 + 1000 });
  assert.deepEqual([asked.asked, asked.changedAt], [true, s.changedAt]);
  assert.equal(act(asked, { type: "asked", asked: true, now: T0 + 2000 }), asked);
  const print = dayFingerprint(DAY.map((e) => e.name));
  assert.equal(parseStoredSession(serializeSession(asked, print), print, ASKS, T0 + 5000).asked, true, "also after a reload");
  assert.equal(parseStoredSession(serializeSession(s, print), print, ASKS, T0 + 5000).asked, false);
});

test("timer: only on a timed exercise; a hold inside a rep dose is not one; sets x sides counts every side", () => {
  const s0 = newSession(ASKS);
  for (const i of [0, 1, 3]) assert.equal(timer(s0, i, T0), s0, DAY[i].name);
  const asks = [exerciseAsk({ name: "Side Plank", sets: 2, reps: "20 sec each side", instructions: null })];
  let s = newSession(asks);
  const seen = [];
  for (let k = 0; k < 4; k++) {
    seen.push(currentUnit(s, asks, 0));
    s = tick(s, 0, T0 + k, asks);
  }
  assert.deepEqual(seen, [{ side: 0, set: 1 }, { side: 1, set: 1 }, { side: 0, set: 2 }, { side: 1, set: 2 }]);
  assert.equal(isComplete(s, asks, 0), true);
});

// ---------------------------------------------------------------------------
// Finishing and the record

const META = { id: "3f2b0c1e-0000-4000-8000-000000000001", dayNumber: 2, dayTitle: "Lower body" };

test("finishEntry: the time, what was done, what was left out, every exercise with its state", () => {
  let s = fill(newSession(ASKS), 0, T0);
  s = tick(s, 2, T0 + 10 * MIN);
  s = act(s, { type: "skip", position: 4, now: T0 + 11 * MIN });
  const e = finishEntry(s, ASKS, META, T0 + 12 * MIN);
  assert.deepEqual(
    { ...e, exercises: e.exercises.map((x) => [x.key, x.done, x.asked, x.state].join("|")) },
    {
      ...META,
      startedAt: T0,
      finishedAt: T0 + 12 * MIN,
      seconds: 720,
      done: 1,
      total: 5,
      leftOut: ["Isometric Neck Rotation", "Hip Flexor Stretch", "Wall Jefferson Curl", "Leg Curl"],
      exercises: [
        "mini-band clamshell|3|3|done",
        "isometric neck rotation|0|1|none",
        "hip flexor stretch|1|2|part",
        "wall jefferson curl|0|1|none",
        "seated cable row|0|3|skipped",
        "leg curl|0|1|none",
      ],
    },
  );
  const extra = finishEntry(fill(s, 4, T0), ASKS, META, T0 + 12 * MIN);
  assert.deepEqual([extra.done, extra.total], [2, 6], "an optional one that was done counts");
  assert.equal(finishEntry(newSession(ASKS), ASKS, META, T0), null, "nothing ticked: nothing to keep");
});

test("finish: as it is, or the rest marked as done too (never an optional one); then no more actions", () => {
  const s = tick(newSession(ASKS), 0, T0);
  const plain = act(s, { type: "finish", markRest: false, now: T0 + 5 });
  assert.deepEqual(plain.ticks, [1, 0, 0, 0, 0, 0]);
  assert.equal(plain.finishedAt, T0 + 5);
  const rest = act(s, { type: "finish", markRest: true, now: T0 + 5 });
  assert.deepEqual(rest.ticks, [3, 1, 2, 1, 0, 1]);
  assert.deepEqual(finishEntry(rest, ASKS, META, T0 + 5).leftOut, []);
  assert.equal(tick(rest, 4, T0 + 6), rest);
});

test("auto-close: a workout whose last tick is more than 12 h old", () => {
  const s = tick(newSession(ASKS), 0, T0);
  assert.equal(isStale(s, T0 + WORKOUT_AUTO_CLOSE_MS), false);
  assert.equal(isStale(s, T0 + WORKOUT_AUTO_CLOSE_MS + 1), true);
  assert.equal(isStale(newSession(ASKS), T0), false);
  assert.equal(finishEntry(s, ASKS, META, s.lastTickAt).finishedAt, T0, "written down as of its last tick");
});

// ---------------------------------------------------------------------------
// The log

const entry = (id, finishedAt, dayNumber = 1) => ({
  id,
  dayNumber,
  dayTitle: "Upper body",
  startedAt: finishedAt - 60_000,
  finishedAt,
  seconds: 60,
  done: 1,
  total: 1,
  leftOut: [],
  exercises: [{ key: "row", name: "Row", done: 1, asked: 1, state: "done" }],
});

test("log: newest first, the same record only once, a limit, the last one per day", () => {
  let log = [];
  for (const e of [entry("a", T0), entry("c", T0 + 2000, 2), entry("b", T0 + 1000)]) log = addLogEntry(log, e);
  assert.deepEqual(log.map((e) => e.id), ["c", "b", "a"]);
  assert.equal(addLogEntry(log, entry("b", T0 + 1000)).length, 3, "the same id replaces itself");
  for (let k = 0; k < WORKOUT_LOG_MAX + 5; k++) log = addLogEntry(log, entry(`n${k}`, T0 + 10_000 + k));
  assert.equal(log.length, WORKOUT_LOG_MAX);
});

test("log storage: a round trip; the old list's entries are read, without a made-up id, start or exercises; broken ones go", () => {
  const log = [entry("b", T0 + 1000), entry("a", T0)];
  assert.deepEqual(parseLog(serializeLog(log)), log);
  const old = { dayNumber: 2, dayTitle: "Lower body", finishedAt: T0, minutes: 46, done: 5, total: 6, leftOut: ["Row"] };
  assert.deepEqual(parseLog(JSON.stringify([old, { ...old, minutes: null }])), [
    { dayNumber: 2, dayTitle: "Lower body", finishedAt: T0, done: 5, total: 6, leftOut: ["Row"], id: null, startedAt: null, seconds: 2760, exercises: null },
    { dayNumber: 2, dayTitle: "Lower body", finishedAt: T0, done: 5, total: 6, leftOut: ["Row"], id: null, startedAt: null, seconds: null, exercises: null },
  ]);
  const good = entry("ok", T0);
  const broken = [
    null, 7, "x", {}, { ...good, dayNumber: 0 }, { ...good, done: 2 }, { ...good, leftOut: [1] }, { ...good, id: 5 },
    { ...good, exercises: [{ key: "row" }] }, { ...good, exercises: [{ ...good.exercises[0], state: "great" }] }, { ...old, minutes: "46" },
  ];
  assert.deepEqual(parseLog(JSON.stringify([...broken, good])).map((e) => e.id), ["ok"]);
  for (const raw of [null, undefined, "", "{", "{}", "7"]) assert.deepEqual(parseLog(raw), []);
});

// ---------------------------------------------------------------------------
// The session's storage format

test("storage keys: v3 sessions per day, one log per program; the first version's prefix is legacy", () => {
  assert.equal(workoutStorageKey("prog", 2), "twa-workout:v3:prog:2");
  assert.equal(workoutStorageKey("prog", 2, 2), "twa-workout:v2:prog:2");
  assert.equal(workoutLogKey("prog"), "twa-workout-log:v1:prog");
  assert.equal(LEGACY_WORKOUT_PREFIX, "twa-workout:v1:");
  assert.equal(dayFingerprint(["a", "b"]) === dayFingerprint(["b", "a"]), false);
});

const FP = dayFingerprint(DAY.map((e) => e.name));

test("session storage: a round trip keeps ticks, skips, the place, the stopwatch and the timer", () => {
  let s = tick(newSession(ASKS), 0, T0);
  s = act(s, { type: "skip", position: 4, now: T0 });
  s = act(s, { type: "go", position: 2, now: T0 });
  s = clock(timer(s, 2, T0 + 1000), T0 + 1000 + PREP_MS + 500);
  assert.deepEqual(parseStoredSession(serializeSession(s, FP), FP, ASKS), s);
});

test("session storage: the running workout of the old list (v2) goes on in the deck", () => {
  const v2 = {
    v: 2, fp: FP, startedAt: T0, lastTickAt: T0 + 5000, ticks: [3, 1, 1, 0, 0, 0], hidden: [false, false, false, false, true, false],
    accepted: [false, false, false, false, false, false], open: null, upNext: null, timer: { position: 2, baseMs: 0, since: T0, targetTicked: false }, finishedAt: null,
  };
  const s = parseStoredSession(JSON.stringify(v2), FP, ASKS);
  assert.deepEqual([s.ticks, s.skipped, s.at, s.startedAt, s.since, s.lastTickAt, s.timer], [v2.ticks, v2.hidden, 2, T0, T0, T0 + 5000, null]);
  assert.equal(parseStoredSession(JSON.stringify({ ...v2, open: 5 }), FP, ASKS).at, 5);
  assert.equal(parseStoredSession(JSON.stringify({ ...v2, ticks: [1] }), FP, ASKS), null);
});

test("session storage: another day, another version, a broken shape or a finished one gives null; ticks fit today's sets", () => {
  const s = fill(tick(newSession(ASKS), 0, T0), 0, T0 + 1);
  const raw = JSON.parse(serializeSession(s, FP));
  const parse = (o) => parseStoredSession(typeof o === "string" ? o : JSON.stringify(o), FP, ASKS);
  for (const bad of [
    "", "{", "[]", "null", { ...raw, v: 1 }, { ...raw, v: 4 }, { ...raw, fp: "other" }, { ...raw, finishedAt: T0 }, { ...raw, ticks: [1, 2] },
    { ...raw, ticks: [-1, 0, 0, 0, 0, 0] }, { ...raw, skipped: [0] }, { ...raw, at: "1" }, { ...raw, since: "now" }, { ...raw, baseMs: -1 },
    { ...raw, timer: { position: 9, phase: "run", baseMs: 0, since: null } }, { ...raw, timer: { position: 2, phase: "x", baseMs: 0, since: null } },
  ]) assert.equal(parse(bad), null, JSON.stringify(bad));
  const fewer = DAY.map((e, i) => exerciseAsk(i === 0 ? { ...e, sets: 2 } : e));
  assert.equal(parseStoredSession(JSON.stringify(raw), FP, fewer).ticks[0], 2);
  const noTimer = parse({ ...raw, timer: { position: 0, phase: "run", baseMs: 0, since: T0 } });
  assert.equal(noTimer.timer, null, "the exercise is not timed any more");
  assert.equal(hasTicks(noTimer), true);
});

test("the list, ticking the ones above: only what is missing, all at once, and half-done ones are finished", () => {
  const { openAbove, doneCount, readyToFinish } = W;
  const asks = [...DAY.slice(0, 5), { ...DAY[5], off: true }, { ...DAY[1], name: "Row" }, { ...DAY[0], name: "Curl" }].map(exerciseAsk);
  let s = tick(newSession(asks), 0, T0, asks); // 0: 1 of 3 sets
  s = act(s, { type: "skip", position: 1, hurts: true, now: T0 }, asks); // 1: hurt, skipped by the client
  s = act(s, { type: "setAll", position: 7, done: true, now: T0 + MIN }, asks);
  assert.deepEqual(openAbove(s, asks, 7), [0, 2, 3, 6], "not the skipped (1), the optional (4), nor Alişan's (5)");
  assert.deepEqual(openAbove(s, asks, 0), []);
  assert.deepEqual(doneCount(s, asks), { done: 1, total: 7 }, "what Alişan skipped does not count");
  assert.equal(readyToFinish(s, asks), false);

  const all = act(s, { type: "setAbove", position: 7, now: T0 + 2 * MIN }, asks);
  assert.deepEqual(all.ticks, [3, 0, 2, 1, 0, 0, 1, 3]);
  assert.equal(all.skipped[1], true);
  assert.equal(all.lastTickAt, T0 + 2 * MIN);
  assert.equal(readyToFinish(all, asks), true, "the optional one never holds it up");
  assert.equal(act(all, { type: "setAbove", position: 7, now: T0 + 3 * MIN }, asks), all, "nothing left: the same object");
  assert.equal(readyToFinish(newSession([asks[4]]), [asks[4]]), false, "nothing done: nothing to finish");
});

test("the list, Undo: exactly what was there comes back, also 1 of 3 sets or a skip", () => {
  const { openAbove, marksOf } = W;
  let s = tick(newSession(ASKS), 0, T0);
  s = act(s, { type: "skip", position: 4, now: T0 });
  s = act(s, { type: "setAll", position: 5, done: true, now: T0 });
  const marks = marksOf(s, openAbove(s, ASKS, 5));
  assert.deepEqual(marks.map((m) => [m.position, m.ticks]), [[0, 1], [1, 0], [2, 0], [3, 0]]);
  const back = act(act(s, { type: "setAbove", position: 5, now: T0 + 1 }), { type: "putBack", marks, now: T0 + 2 });
  assert.deepEqual([back.ticks, back.skipped], [s.ticks, s.skipped]);
  assert.equal(back.lastTickAt, T0 + 2, "bringing it back is the newest thing that happened");

  // A whole one is unticked, a skipped one with one set is ticked: each comes back as it was.
  const none = act(s, { type: "setAll", position: 5, done: false, now: T0 + 3 });
  assert.equal(act(none, { type: "putBack", marks: marksOf(s, [5]), now: T0 + 4 }).ticks[5], 1);
  const hurt = act(s, { type: "skip", position: 0, hurts: true, now: T0 + 3 });
  const ticked = act(hurt, { type: "setAll", position: 0, done: true, now: T0 + 4 });
  assert.deepEqual([ticked.ticks[0], ticked.skipped[0]], [3, false]);
  const again = act(ticked, { type: "putBack", marks: marksOf(hurt, [0]), now: T0 + 5 });
  assert.deepEqual([again.ticks[0], again.skipped[0]], [1, true]);

  assert.equal(act(s, { type: "putBack", marks: marksOf(s, [0, 5]), now: T0 }), s, "nothing to bring back");
  for (const bad of [{ position: 9, ticks: 1, skipped: false }, { position: 0, ticks: 4, skipped: false }, { position: 0, ticks: -1, skipped: false }])
    assert.equal(act(s, { type: "putBack", marks: [bad], now: T0 }), s, JSON.stringify(bad));
});
