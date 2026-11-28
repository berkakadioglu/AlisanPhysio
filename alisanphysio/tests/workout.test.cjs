/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Workout mode logic (src/lib/workout.ts): what one exercise asks for, the
// session reducer, the ring timer phases, progress, finish stats and the
// localStorage helpers. Pure: every action carries its own `now`.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");

const W = require("../src/lib/workout.ts");
const {
  exerciseAsk,
  newSession,
  workoutStep,
  primaryFor,
  timerElapsed,
  timerPhase,
  progressFraction,
  finishStats,
  hasProgress,
  canResume,
  resumeInfo,
  upNext,
  canLater,
  canBack,
  canSkip,
  optionalPending,
  workoutStorageKey,
  dayFingerprint,
  serializeSession,
  parseStoredSession,
  WORKOUT_STORAGE_VERSION,
  WORKOUT_MAX_AGE_MS,
  workoutCoaching,
} = W;

// One day with every kind of dose.
const DAY = [
  { name: "Mini-Band Clamshell", sets: 3, reps: "8-12 reps each side", instructions: "Goal: hips" }, // 0 reps, 3 sets, each side
  { name: "Isometric Neck Rotation", sets: 1, reps: "8 reps, hold 3-5 sec", instructions: null }, // 1 reps + hold
  { name: "Hip Flexor Stretch", sets: null, reps: "30-45 sec each side", instructions: null }, // 2 timed each side
  { name: "Wall Jefferson Curl", sets: null, reps: "Follow the video", instructions: null }, // 3 free
  { name: "Seated Cable Row", sets: 1, reps: "10", instructions: "OPTIONAL!!!\nGoal: extra" }, // 4 optional
  { name: "Leg Curl", sets: null, reps: "8-12", instructions: null }, // 5 plain reps, sets null
];
const ASKS = DAY.map(exerciseAsk);
const T0 = 1_700_000_000_000;
const act = (s, type, now, extra = {}) => workoutStep(s, { type, now, ...extra }, ASKS);
const at = (s) => s.queue[s.pos];

// ---------------------------------------------------------------------------
// What one exercise asks for

test("exerciseAsk: sets (null -> 1), dose kind, timed sides, hold, free text, optional", () => {
  const [clam, neck, hip, curl, row, leg] = ASKS;
  assert.equal(clam.sets, 3);
  assert.equal(clam.kind, "reps");
  assert.equal(clam.side, true);
  assert.equal(clam.timedSides, 1, "reps each side is not a timer");
  assert.equal(clam.amount, "8-12");
  assert.equal(clam.optional, false);

  assert.equal(neck.kind, "reps_hold");
  assert.equal(neck.amount, "8");
  assert.equal(neck.hold, "3-5");
  assert.equal(neck.holdUnit, "sec");

  assert.equal(hip.kind, "time");
  assert.equal(hip.sets, 1);
  assert.equal(hip.timedSides, 2, "timed each side = two timer rounds");
  assert.equal(hip.lowSec, 30);
  assert.equal(hip.highSec, 45);
  assert.equal(hip.unit, "sec");
  assert.equal(hip.amount, "30-45");

  assert.equal(curl.kind, "free");
  assert.equal(curl.free, "Follow the video");
  assert.equal(curl.sets, 1);

  assert.equal(row.optional, true);
  assert.equal(leg.sets, 1);

  const minutes = exerciseAsk({ name: "Breathing", sets: 1, reps: "2-3 min", instructions: null });
  assert.equal(minutes.kind, "time");
  assert.equal(minutes.timedSides, 1);
  assert.deepEqual([minutes.lowSec, minutes.highSec, minutes.unit], [120, 180, "min"]);

  const empty = exerciseAsk({ name: "Daily routine", sets: 0, reps: null, instructions: "" });
  assert.equal(empty.kind, "free");
  assert.equal(empty.free, "", "no text: the UI shows the 'follow the video' line");
  assert.equal(empty.sets, 1, "0 sets counts as one");
});

test("workoutCoaching: goal and tempo apart; How to without the goal, the tempo and the text's Sets x Reps", () => {
  // Live example: the row says 1 x 15, the text says 2 x 15. The row wins; the text's part is dropped.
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

  const plain = workoutCoaching("Just follow along slowly.");
  assert.deepEqual(plain.goal, []);
  assert.equal(plain.tempo, null);
  assert.deepEqual(plain.howTo.sections.map((s) => s.kind), ["text"]);
  assert.equal(workoutCoaching("OPTIONAL!!!\nGoal: extra").howTo.optional, true);
  assert.deepEqual(workoutCoaching(null), { goal: [], tempo: null, howTo: { optional: false, sections: [] } });
});

// ---------------------------------------------------------------------------
// Reducer

test("a new session: every position queued in order, nothing done, timer idle", () => {
  const s = newSession(DAY.length, T0);
  assert.deepEqual(s.queue, [0, 1, 2, 3, 4, 5]);
  assert.equal(s.pos, 0);
  assert.deepEqual(s.status, [null, null, null, null, null, null]);
  assert.deepEqual(s.sets, [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(s.accepted, [false, false, false, false, false, false]);
  assert.equal(s.side, 1);
  assert.deepEqual(s.timer, { baseMs: 0, since: null });
  assert.equal(s.startedAt, T0);
  assert.equal(s.finishedAt, null);
  assert.equal(hasProgress(s), false);
  assert.equal(canResume(s), false);
});

test("reps with 3 sets: one tap = one set; after the last set it is done and the next opens", () => {
  let s = newSession(DAY.length, T0);
  assert.deepEqual(primaryFor(s, ASKS, T0), { kind: "set_done", set: 1 });
  s = act(s, "primary", T0 + 1000);
  assert.equal(s.sets[0], 1);
  assert.equal(s.pos, 0, "still on the same exercise");
  assert.deepEqual(primaryFor(s, ASKS, T0), { kind: "set_done", set: 2 });
  s = act(s, "primary", T0 + 2000);
  assert.deepEqual(primaryFor(s, ASKS, T0), { kind: "set_done", set: 3 });
  s = act(s, "primary", T0 + 3000);
  assert.equal(s.status[0], "done");
  assert.equal(s.sets[0], 3);
  assert.equal(at(s), 1, "the next one opened by itself");
  assert.equal(s.updatedAt, T0 + 3000);
  assert.equal(hasProgress(s), true);
});

test("reps + hold and plain reps (sets null): a single tap finishes them, label Done", () => {
  let s = act(newSession(DAY.length, T0), "jump", T0, { pos: 1 });
  assert.deepEqual(primaryFor(s, ASKS, T0), { kind: "done" });
  s = act(s, "primary", T0 + 1);
  assert.equal(s.status[1], "done");
  assert.equal(at(s), 2);
  s = act(s, "jump", T0 + 2, { pos: 5 });
  assert.deepEqual(primaryFor(s, ASKS, T0), { kind: "done" });
});

test("free dose: one tap = done", () => {
  let s = act(newSession(DAY.length, T0), "jump", T0, { pos: 3 });
  assert.deepEqual(primaryFor(s, ASKS, T0), { kind: "done" });
  s = act(s, "primary", T0 + 5);
  assert.equal(s.status[3], "done");
  assert.equal(at(s), 4);
});

test("timed each side: count down to the lower bound, Other side, then Done; pause and resume", () => {
  let s = act(newSession(DAY.length, T0), "jump", T0, { pos: 2 });
  assert.deepEqual(primaryFor(s, ASKS, T0), { kind: "start" });
  s = act(s, "primary", T0); // Start timer
  assert.equal(s.timer.since, T0);
  assert.deepEqual(primaryFor(s, ASKS, T0 + 10_000), { kind: "pause" });

  s = act(s, "primary", T0 + 10_000); // Pause at 10 s
  assert.deepEqual(s.timer, { baseMs: 10_000, since: null });
  assert.deepEqual(primaryFor(s, ASKS, T0 + 50_000), { kind: "resume" }, "a paused timer never moves");

  s = act(s, "primary", T0 + 20_000); // Resume
  assert.equal(s.timer.since, T0 + 20_000);
  assert.equal(timerElapsed(s.timer, T0 + 40_000), 30_000);
  assert.deepEqual(primaryFor(s, ASKS, T0 + 40_000), { kind: "other_side" }, "lower bound reached");
  // A locked phone for minutes: still the upper bound, still Other side.
  assert.deepEqual(primaryFor(s, ASKS, T0 + 600_000), { kind: "other_side" });

  s = act(s, "primary", T0 + 600_000); // Other side
  assert.equal(s.side, 2);
  assert.deepEqual(s.timer, { baseMs: 0, since: null });
  assert.equal(s.status[2], null, "one set = both sides");
  assert.deepEqual(primaryFor(s, ASKS, T0 + 600_000), { kind: "start" });

  s = act(s, "primary", T0 + 700_000); // Start, second side
  assert.deepEqual(primaryFor(s, ASKS, T0 + 715_000), { kind: "pause" });
  assert.deepEqual(primaryFor(s, ASKS, T0 + 730_000), { kind: "done" });
  s = act(s, "primary", T0 + 735_000); // Done
  assert.equal(s.status[2], "done");
  assert.equal(at(s), 3);
  assert.equal(s.side, 1, "the next exercise starts on the first side");
});

test("timed with sets > 1 repeats the rounds (each side inside each set)", () => {
  const asks = [exerciseAsk({ name: "Side plank", sets: 2, reps: "20 sec each side", instructions: null })];
  const step = (s, type, now) => workoutStep(s, { type, now }, asks);
  let s = newSession(1, T0);
  const round = (from) => {
    s = step(s, "primary", from); // start
    return from + 20_000;
  };
  let now = round(T0);
  assert.deepEqual(primaryFor(s, asks, now), { kind: "other_side" });
  s = step(s, "primary", now);
  now = round(now + 1000);
  assert.deepEqual(primaryFor(s, asks, now), { kind: "set_done", set: 1 });
  s = step(s, "primary", now);
  assert.equal(s.sets[0], 1);
  assert.equal(s.side, 1, "set 2 starts on the first side again");
  assert.equal(s.finishedAt, null);
  now = round(now + 1000);
  s = step(s, "primary", now);
  now = round(now + 1000);
  assert.deepEqual(primaryFor(s, asks, now), { kind: "set_done", set: 2 });
  s = step(s, "primary", now);
  assert.equal(s.status[0], "done");
  assert.equal(s.finishedAt, now, "the last exercise ends the workout");
});

test("optional: a question first (no primary), Do it, or Skip it which is never missed", () => {
  let s = act(newSession(DAY.length, T0), "jump", T0, { pos: 4 });
  assert.equal(optionalPending(s, ASKS), true);
  assert.deepEqual(primaryFor(s, ASKS, T0), { kind: "optional" });
  assert.deepEqual(act(s, "primary", T0 + 1), s, "primary does nothing while the question is open");
  const accepted = act(s, "acceptOptional", T0 + 2);
  assert.equal(accepted.accepted[4], true);
  assert.equal(optionalPending(accepted, ASKS), false);
  assert.deepEqual(primaryFor(accepted, ASKS, T0), { kind: "done" });

  s = act(s, "skip", T0 + 3);
  assert.equal(s.status[4], "skipped");
  assert.equal(at(s), 5);
  const stats = finishStats(s, ASKS, T0 + 60_000);
  assert.equal(stats.missed, 0, "skipping an optional is never missed");
  assert.equal(stats.optionalSkipped, 1);
});

test("Later: moves the exercise to the end (status later); disabled on the last and on a done item", () => {
  let s = newSession(DAY.length, T0);
  s = act(s, "primary", T0 + 1); // one set of the clamshell done
  assert.equal(canLater(s), true);
  s = act(s, "later", T0 + 2);
  assert.deepEqual(s.queue, [1, 2, 3, 4, 5, 0]);
  assert.equal(s.pos, 0);
  assert.equal(at(s), 1, "the next one is up");
  assert.equal(s.status[0], "later");
  assert.equal(s.sets[0], 1, "sets already done are kept");

  // The last queue item can't go later.
  let last = act(s, "jump", T0 + 3, { pos: 5 });
  assert.equal(at(last), 0);
  assert.equal(canLater(last), false);
  assert.deepEqual(act(last, "later", T0 + 4), last);
  assert.equal(last.status[0], "later", "it shows 'Back from later'");
  // It still needs its remaining two sets.
  last = act(last, "primary", T0 + 5);
  assert.equal(last.sets[0], 2);

  // A done item can't go later.
  let done = act(newSession(DAY.length, T0), "jump", T0, { pos: 1 });
  done = act(done, "primary", T0 + 1);
  done = act(done, "back", T0 + 2);
  assert.equal(at(done), 1);
  assert.equal(canLater(done), false);
  assert.deepEqual(act(done, "later", T0 + 3), done);
});

test("Later after a jump: never lands on a done exercise; off when nothing else is left", () => {
  const plain = Array.from({ length: 4 }, (_, i) => exerciseAsk({ name: `E${i}`, sets: 1, reps: "10", instructions: null }));
  const step = (s, type, now, extra = {}) => workoutStep(s, { type, now, ...extra }, plain);
  // A, B, C, D: jump to C, do C and D; it wraps to A.
  let s = step(newSession(4, T0), "jump", T0 + 1, { pos: 2 });
  s = step(s, "primary", T0 + 2);
  s = step(s, "primary", T0 + 3);
  assert.deepEqual([s.pos, s.queue[s.pos]], [0, 0], "back at A");
  s = step(s, "later", T0 + 4); // A later: B is up
  assert.deepEqual(s.queue, [1, 2, 3, 0]);
  assert.equal(s.queue[s.pos], 1);
  s = step(s, "later", T0 + 5); // B later: A is up (C and D are done)
  assert.deepEqual(s.queue, [2, 3, 0, 1]);
  assert.equal(s.queue[s.pos], 0, "the first unfinished one, not done C");
  assert.equal(s.status[s.queue[s.pos]], "later");
  // Only B and A are left; on A, Later is still fine (B waits). Do A: only B is left, and it is last.
  s = step(s, "primary", T0 + 6);
  assert.equal(s.queue[s.pos], 1);
  assert.equal(canLater(s), false);

  // Everything else done, A first in the queue: Later would only come straight back, so it is off.
  let alone = step(newSession(4, T0), "jump", T0, { pos: 1 });
  alone = step(alone, "primary", T0 + 1); // B
  alone = step(alone, "primary", T0 + 2); // C
  alone = step(alone, "primary", T0 + 3); // D, then it wraps to A
  assert.deepEqual([alone.pos, alone.queue[alone.pos]], [0, 0]);
  assert.equal(canLater(alone), false);
  assert.equal(step(alone, "later", T0 + 4), alone);
});

test("Skip on a done exercise (after Back) never turns it into skipped; Skip is disabled there", () => {
  let s = newSession(DAY.length, T0);
  s = act(s, "jump", T0, { pos: 1 });
  s = act(s, "primary", T0 + 1); // neck done
  s = act(s, "back", T0 + 2);
  assert.equal(at(s), 1);
  assert.equal(canSkip(s), false);
  s = act(s, "skip", T0 + 3);
  assert.equal(s.status[1], "done", "still done");
  assert.equal(at(s), 2, "it only moved on");
  assert.equal(canSkip(s), true);
});

test("Skip: status skipped, advance; Back: previous item; a done item's primary is Next", () => {
  let s = newSession(DAY.length, T0);
  assert.equal(canBack(s), false);
  s = act(s, "skip", T0 + 1);
  assert.equal(s.status[0], "skipped");
  assert.equal(at(s), 1);
  s = act(s, "primary", T0 + 2); // neck done
  assert.equal(at(s), 2);
  assert.equal(canBack(s), true);
  s = act(s, "back", T0 + 3);
  assert.equal(at(s), 1);
  assert.deepEqual(primaryFor(s, ASKS, T0), { kind: "next" });
  s = act(s, "back", T0 + 4);
  assert.equal(at(s), 0);
  assert.equal(s.status[0], "skipped");
  assert.deepEqual(primaryFor(s, ASKS, T0), { kind: "set_done", set: 1 }, "a skipped one can still be done");
  // Next from a done item goes to the next one that isn't finished.
  s = act(s, "jump", T0 + 5, { pos: 1 });
  s = act(s, "primary", T0 + 6);
  assert.equal(at(s), 2);
  // Back resets the timer and the side.
  s = act(s, "primary", T0 + 7); // start the hip timer
  s = act(s, "back", T0 + 8);
  assert.deepEqual(s.timer, { baseMs: 0, since: null });
  assert.equal(s.side, 1);
});

test("Jump: any queue item; the next one after a jump skips finished items and wraps around", () => {
  let s = newSession(DAY.length, T0);
  s = act(s, "jump", T0 + 1, { pos: 4 });
  assert.equal(at(s), 4);
  s = act(s, "acceptOptional", T0 + 2);
  s = act(s, "primary", T0 + 3); // row done
  assert.equal(at(s), 5);
  assert.equal(upNext(s), 0, "after the last one: back to the first unfinished");
  s = act(s, "primary", T0 + 4); // leg curl done
  assert.equal(at(s), 0, "wrapped to the clamshell");
  assert.equal(s.finishedAt, null);
  // Out-of-range jumps are clamped.
  assert.equal(act(s, "jump", T0 + 5, { pos: 99 }).pos, 5);
  assert.equal(act(s, "jump", T0 + 5, { pos: -3 }).pos, 0);
});

test("finish: after the last unfinished item; progress = (done + skipped) / total; stats", () => {
  let s = newSession(DAY.length, T0);
  assert.equal(progressFraction(s), 0);
  s = act(s, "skip", T0 + 60_000); // clamshell skipped (not optional): missed
  assert.equal(progressFraction(s), 1 / 6);
  s = act(s, "primary", T0 + 120_000); // neck
  s = act(s, "skip", T0 + 180_000); // hip
  s = act(s, "primary", T0 + 240_000); // curl
  s = act(s, "skip", T0 + 300_000); // row (optional)
  assert.equal(upNext(s), null, "Last one. Almost there.");
  assert.equal(progressFraction(s), 5 / 6);
  s = act(s, "primary", T0 + 41 * 60_000); // leg curl
  assert.equal(progressFraction(s), 1);
  assert.equal(s.finishedAt, T0 + 41 * 60_000);
  assert.equal(canResume(s), false, "a finished workout is not resumable");
  const stats = finishStats(s, ASKS, T0 + 99 * 60_000);
  assert.deepEqual(stats, { minutes: 41, missed: 2, optionalSkipped: 1 }, "time stops at the finish");
  assert.equal(finishStats(newSession(6, T0), ASKS, T0 + 10).minutes, 1, "at least one minute");

  // The explicit finish action ends it where it is; unfinished items count as missed.
  const early = act(act(newSession(DAY.length, T0), "primary", T0 + 1), "finish", T0 + 5 * 60_000);
  assert.equal(early.finishedAt, T0 + 5 * 60_000);
  assert.deepEqual(finishStats(early, ASKS, T0), { minutes: 5, missed: 5, optionalSkipped: 1 });
});

test("pause: stops a running timer and keeps the time; no-op otherwise", () => {
  let s = act(newSession(DAY.length, T0), "jump", T0, { pos: 2 });
  assert.deepEqual(act(s, "pause", T0 + 1).timer, s.timer);
  s = act(s, "primary", T0 + 1000);
  s = act(s, "pause", T0 + 6000);
  assert.deepEqual(s.timer, { baseMs: 5000, since: null });
  // A pause long after the upper bound keeps the upper bound.
  s = act(s, "primary", T0 + 7000);
  s = act(s, "pause", T0 + 900_000);
  assert.deepEqual(s.timer, { baseMs: 45_000, since: null });
});

test("resumeInfo: the current exercise, its next set when one is done, the progress", () => {
  let s = newSession(DAY.length, T0);
  s = act(s, "primary", T0 + 1);
  assert.deepEqual(resumeInfo(s), { index: 0, set: 2, fraction: 0 });
  s = act(s, "skip", T0 + 2);
  assert.deepEqual(resumeInfo(s), { index: 1, set: null, fraction: 1 / 6 });
  assert.equal(canResume(s), true);
});

// ---------------------------------------------------------------------------
// Timer phases

test("timerPhase: idle, running, paused, target, max; ring fraction and remaining", () => {
  assert.deepEqual(timerPhase(30, 45, 0, false), { phase: "idle", remainingMs: 30_000, elapsedMs: 0, fraction: 0 });
  assert.deepEqual(timerPhase(30, 45, 10_000, true), { phase: "running", remainingMs: 20_000, elapsedMs: 10_000, fraction: 1 / 3 });
  assert.deepEqual(timerPhase(30, 45, 10_000, false), { phase: "paused", remainingMs: 20_000, elapsedMs: 10_000, fraction: 1 / 3 });
  assert.deepEqual(timerPhase(30, 45, 30_000, true), { phase: "target", remainingMs: 0, elapsedMs: 30_000, fraction: 1 });
  assert.deepEqual(timerPhase(30, 45, 40_000, false), { phase: "target", remainingMs: 0, elapsedMs: 40_000, fraction: 1 });
  assert.deepEqual(timerPhase(30, 45, 45_000, true), { phase: "max", remainingMs: 0, elapsedMs: 45_000, fraction: 1 });
  assert.deepEqual(timerPhase(30, 45, 999_000, true), { phase: "max", remainingMs: 0, elapsedMs: 45_000, fraction: 1 }, "stops at the upper bound by itself");
  // One value ("20 sec"): the countdown ends at the top straight away.
  assert.equal(timerPhase(20, 20, 20_000, true).phase, "max");
  assert.equal(timerPhase(20, 20, 19_999, true).phase, "running");
  // A reversed range reads as its lower bound only.
  assert.equal(timerPhase(45, 30, 45_000, true).phase, "max");
});

test("timerElapsed: timestamp based (a hidden tab never drifts)", () => {
  assert.equal(timerElapsed({ baseMs: 0, since: null }, T0), 0);
  assert.equal(timerElapsed({ baseMs: 4000, since: null }, T0), 4000);
  assert.equal(timerElapsed({ baseMs: 4000, since: T0 }, T0 + 6000), 10_000);
  assert.equal(timerElapsed({ baseMs: 0, since: T0 + 10 }, T0), 0, "a clock that went back never goes negative");
});

// ---------------------------------------------------------------------------
// Storage

test("storage key and fingerprint: scope + day number; exercise names in order, no ids", () => {
  assert.equal(WORKOUT_STORAGE_VERSION, 1);
  assert.equal(workoutStorageKey("abc123", 2), "twa-workout:v1:abc123:2");
  const names = DAY.map((d) => d.name);
  const fp = dayFingerprint(names);
  assert.equal(typeof fp, "string");
  assert.equal(dayFingerprint([...names]), fp, "same names, same fingerprint");
  assert.notEqual(dayFingerprint([...names].reverse()), fp, "order matters");
  assert.notEqual(dayFingerprint(names.map((n, i) => (i === 3 ? `${n} 2` : n))), fp, "a renamed exercise");
  assert.notEqual(dayFingerprint([...names, "Extra"]), fp, "an added exercise");
  assert.notEqual(dayFingerprint(["a b", "c"]), dayFingerprint(["a", "b c"]));
});

test("serialize / parse: a round trip keeps the session; bad or stale data is thrown away", () => {
  const fp = dayFingerprint(DAY.map((d) => d.name));
  let s = newSession(DAY.length, T0);
  s = act(s, "primary", T0 + 1000);
  s = act(s, "later", T0 + 2000);
  s = act(s, "primary", T0 + 3000);
  s = act(s, "primary", T0 + 4000); // start the hip timer
  const raw = serializeSession(s, fp);
  const stored = JSON.parse(raw);
  assert.equal(stored.v, WORKOUT_STORAGE_VERSION);
  assert.equal(stored.fp, fp);
  assert.doesNotMatch(raw, /"id"|"name"/, "positions only, never ids or names");
  const opts = { fingerprint: fp, total: DAY.length, now: T0 + 60_000 };
  assert.deepEqual(parseStoredSession(raw, opts), s);

  const bad = (value) => parseStoredSession(typeof value === "string" ? value : JSON.stringify(value), opts);
  assert.equal(parseStoredSession(null, opts), null);
  assert.equal(bad("{not json"), null);
  assert.equal(bad("null"), null);
  assert.equal(bad({ ...stored, v: 2 }), null, "another version");
  assert.equal(bad({ ...stored, fp: "x" }), null, "Alişan edited the day");
  assert.equal(parseStoredSession(raw, { ...opts, now: s.updatedAt + WORKOUT_MAX_AGE_MS + 1 }), null, "older than 48 hours");
  assert.deepEqual(parseStoredSession(raw, { ...opts, now: s.updatedAt + WORKOUT_MAX_AGE_MS - 1 }), s);
  assert.equal(WORKOUT_MAX_AGE_MS, 48 * 60 * 60 * 1000);
  assert.equal(bad({ ...stored, queue: [0, 1, 2, 3, 4] }), null, "queue must hold every position");
  assert.equal(bad({ ...stored, queue: [0, 0, 2, 3, 4, 5] }), null, "no repeats");
  assert.equal(bad({ ...stored, pos: 6 }), null);
  assert.equal(bad({ ...stored, status: ["done", "nope", null, null, null, null] }), null);
  assert.equal(bad({ ...stored, sets: [1, -1, 0, 0, 0, 0] }), null);
  assert.equal(bad({ ...stored, side: 3 }), null);
  assert.equal(bad({ ...stored, accepted: [true] }), null);
  assert.equal(bad({ ...stored, timer: { baseMs: "x", since: null } }), null);
  assert.equal(parseStoredSession(raw, { ...opts, total: 7 }), null, "a different exercise count");
  const finished = { ...stored, finishedAt: T0 + 5000 };
  assert.equal(bad(finished), null, "a finished workout is never resumed");
});
