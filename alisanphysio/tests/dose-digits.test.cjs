/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// A dose must never be misread: the digits that come out are the digits that
// went in, on the client's screens, in the editor and in the texts it writes.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseDose, DOSE_PRESETS, writeDose, newExerciseDose, toggleSide } = require("../src/app/admin/editor/dose.ts");
const { textDose } = require("../src/lib/text-dose.ts");
const { exerciseAsk, isTimed, serializeSession, parseStoredSession, newSession, dayFingerprint, ticksAs } = require("../src/lib/workout.ts");
const { takeUp, meet } = require("../src/lib/workout-keep.ts");
const { doseStats, doseLine } = require("../src/components/workout/workout-text.ts");
const { coachingContent } = require("../src/lib/coaching-blocks.ts");
const { exerciseEffort } = require("../src/lib/program-detail.ts");

const numbers = (text) => text.match(/\d+/g) ?? [];
const amounts = (d) => (d.kind === "reps" ? [d.reps] : d.kind === "time" ? [d.time] : d.kind === "reps_hold" ? [d.reps, d.hold] : [d.text]);
const ask = (sets, reps, instructions = null) => exerciseAsk({ name: "x", sets, reps, instructions });
const line = (reps, lang = "en") => doseLine(lang, ask(1, reps));
const stats = (reps, lang = "en") => doseStats(lang, ask(1, reps)).map((s) => `${s.value} ${s.label}`.trim()).join(" · ");

/** Every number of the text comes out whole and in order, everywhere it is read. */
function keepsDigits(text) {
  const dose = parseDose(text);
  assert.deepEqual(amounts(dose).flatMap(numbers), numbers(text), `${JSON.stringify(text)} -> ${JSON.stringify(dose)}`);
  for (const lang of ["en", "tr"]) {
    const shown = ask(null, text);
    const alone = shown.kind === "reps" || shown.kind === "reps_hold" ? ["1"] : [];
    assert.deepEqual(numbers(doseLine(lang, shown)), [...alone, ...numbers(text)], `${text}: the line (${lang})`);
    assert.deepEqual(doseStats(lang, shown).flatMap((s) => numbers(s.value)), [...alone, ...numbers(text)], `${text}: the stats (${lang})`);
  }
  return dose;
}

test("a hold is a time of its own: the doses that were shown wrong", () => {
  const time = (value, low, high, side = false, unit = "sec") => ({ kind: "time", time: value, unit, low, high, side });
  assert.deepEqual(parseDose("45 sec hold"), time("45", 45, 45));
  assert.deepEqual(parseDose("20 secs hold each side"), time("20", 20, 20, true));
  assert.deepEqual(parseDose("20-30 sec hold"), time("20-30", 20, 30));
  assert.deepEqual(parseDose("20–30 Sec Hold/side"), time("20-30", 20, 30, true));
  assert.deepEqual(parseDose("45-second hold"), time("45", 45, 45));
  assert.deepEqual(parseDose("hold for 45 sec"), time("45", 45, 45));
  assert.deepEqual(parseDose("Hold 20-30 secs."), time("20-30", 20, 30));
  assert.deepEqual(parseDose("1.5 min hold"), time("1.5", 1.5, 1.5, false, "min"));
  assert.deepEqual(parseDose("5 sec hold"), time("5", 5, 5));
  assert.deepEqual(parseDose("45 sn bekleme"), time("45", 45, 45));
  assert.deepEqual(parseDose("20-30 sn bekle, her iki taraf"), time("20-30", 20, 30, true));
  assert.deepEqual(parseDose("1 DAKİKA BEKLEME HER İKİ TARAF"), time("1", 1, 1, true, "min"));

  assert.equal(line("45 sec hold"), "45 sec");
  assert.equal(line("20 secs hold each side"), "20 sec each side");
  assert.equal(line("20-30 sec hold"), "20–30 sec");
  assert.equal(stats("20 secs hold each side"), "20 sec · Each side");
  assert.equal(stats("45 sn bekleme", "tr").startsWith("45 "), true);
  const hold = ask(2, "20 secs hold each side");
  assert.equal(isTimed(hold), true, "with the timer");
  assert.deepEqual([hold.timedSides, hold.units, hold.highSec], [2, 4, 20], "each side has its own");
});

test("two amounts are two only with a word or a sign between them", () => {
  const both = (text, reps, hold, side = false) => {
    const d = parseDose(text);
    assert.deepEqual([d.kind, d.reps, d.hold, d.holdUnit, d.side], ["reps_hold", reps, hold, "sec", side], text);
  };
  both("8 reps, 3 sec hold", "8", "3");
  both("8 reps hold for 3 sec", "8", "3");
  both("8 reps 3 sec hold", "8", "3");
  both("8, 3 sec hold", "8", "3");
  both("8 reps,3 sec hold", "8", "3");
  both("8 + 3 sec hold", "8", "3");
  both("8 reps with a 3-5 sec hold", "8", "3-5");
  both("8-12 reps, hold 3 sec", "8-12", "3");
  both("8 tekrar, 3 sn bekleme", "8", "3");
  both("8 tekrar 3 sn bekle", "8", "3");
  both("8 Reps Each Side — 3–5 sec hold", "8", "3-5", true);
  both("8 reps - 3 sec hold", "8", "3");
  // Without one nobody knows: as he wrote it.
  for (const text of ["8 3 sec hold", "4 5 sec hold", "8,3 sec hold", "2,5 sn bekleme", "8 - 3-5 sec hold", "45 sec, 8 reps", "8 × 3 sec hold"]) {
    assert.deepEqual(parseDose(text), { kind: "free", text, side: false }, text);
    assert.ok(line(text).endsWith(text), text);
  }
});

test("what can't be read is shown as it was written, each side included", () => {
  for (const text of [
    "2,5 dk", "1 min 30 sec", "1 dk 30 sn", "10 each side, then 5 both", "10 / 8 / 6", "8-10-12 reps", "8-12 each leg", "3 × 45 sec hold",
    "3 rounds: 20 sec on, 10 sec off", "each side 10 slow circles", "1.2.3 sec", "20/side5 reps", "AMRAP in 5 min",
  ]) {
    assert.equal(parseDose(text).kind, "free", text);
    assert.equal(line(text), text);
    keepsDigits(text);
  }
  // At its very end it is said by the screen, in the same place.
  assert.equal(line("to failure each side"), "to failure each side");
  assert.equal(stats("5 slow circles each side"), "5 slow circles · Each side");
  // The printed programme and the client's page show the stored text itself.
  assert.match(exerciseEffort({ sets: 2, reps: "20 secs hold each side" }, "en"), /20 secs hold each side/);
});

// Every spelling in the presets, the tests, the library's seed and a real programme.
const SPELLINGS = [
  "8-12", "8–12 Reps", "8 — 12 REP", "6-8 repst", "10", "8-12 reps each side", "10 / side", "10/side", "8 Each Side", "8-12 tekrar her iki taraf",
  "20-30 sec", "20-30 secs", "20-30 seconds", "20-30 secs.", "20-30. secs each side", "30sec", "45 sn", "3 minutes", "2-3 minutes", "2–3 mins", "3 min", "3 dk",
  "8 reps, 3 sec hold", "8-10 reps hold for 3-5 sec each side", "3 min each side", "12-15 reps each side", "15 reps each side", "8-12 reps",
  "8 Reps Each Side — 3–5 sec hold", "6–10 reps", "30-45 sec", "20 secs hold each side", "20-30 secs each side", "3 minutes", "15 reps/side",
  "6 reps each side, 3–5-second holds, if indicated", "45 sec hold", "3–5 sec hold", "8 each side", "8 reps hold for 3 sec each side", "1 minute", "60 saniye", "1 dakika",
];

test("every spelling in use keeps its digits, in both languages", () => {
  SPELLINGS.forEach(keepsDigits);
  for (const preset of DOSE_PRESETS) {
    for (const lang of ["en", "tr"]) {
      for (const side of [false, true]) {
        const text = writeDose(preset, { side, lang });
        assert.equal(keepsDigits(text).kind, preset.kind, text);
        assert.equal(keepsDigits(toggleSide(text, lang)).side, !side);
      }
    }
  }
});

test("random numbers with every unit: the digits that come out are the digits that went in", () => {
  // A fixed seed: a failure is the same one the next time.
  let seed = 20261224;
  const random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const number = () => pick([1, 1, 1, 0]) ? String(Math.floor(random() * pick([10, 100, 1000]))) : `${Math.floor(random() * 20)}${pick([".", ",", "."])}${Math.floor(random() * 100)}`;
  const amount = () => (random() < 0.5 ? number() : `${number()}${pick(["-", "–", " - ", " — "])}${number()}`);
  const reps = ["", " reps", " rep", "reps", " Reps", " tekrar", " repst"];
  const units = [" sec", " secs", " sec.", "sec", " seconds", "-second", " s", " min", " mins", " minutes", " sn", " saniye", " dk", " dakika", "dk", " SN", " DAKİKA"];
  const between = ["", " ", ", ", ",", " + ", " · ", " - ", " — ", " with a ", " hold ", " hold for ", ", hold ", " × ", " x ", "/"];
  const hold = ["", " hold", " holds", " bekleme", " bekle"];
  const side = ["", " each side", "/side", " / side", " per side", " her iki taraf", " her iki tarafa", " HER İKİ TARAF"];
  const kinds = new Map();
  for (let i = 0; i < 20000; i++) {
    const text = pick([
      () => amount() + pick(reps) + pick(side),
      () => amount() + pick(units) + pick(hold) + pick(side),
      () => amount() + pick(side) + pick(units) + pick(hold),
      () => amount() + pick(reps) + pick(side) + pick(between) + amount() + pick(units) + pick(hold),
      () => amount() + pick(reps) + pick(between) + amount() + pick(units) + pick(hold) + pick(side),
      () => pick(["hold ", "Hold for ", "bekle "]) + amount() + pick(units) + pick(side),
    ])();
    const { kind } = keepsDigits(text);
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  }
  // It still reads: not everything ended as free text.
  for (const kind of ["reps", "time", "reps_hold", "free"]) assert.ok(kinds.get(kind) > 500, `${kind}: ${kinds.get(kind)}`);
});

test("a dose in the coaching text, and the one a new exercise gets from the library, are read the same way", () => {
  const text = (dose) => `**Goal:** Open the hip.\n\n**Sets × Reps:** ${dose}\n\n**Cues:**\n- Breathe.`;
  assert.ok(coachingContent(text("1 × 45 sec hold")).sections.length > 0);
  assert.deepEqual(textDose(text("2 × 45 sec hold")), { sets: 2, dose: { kind: "time", time: "45", unit: "sec", low: 45, high: 45, side: false } });
  assert.deepEqual(newExerciseDose(text("2 × 20-30 sec hold each side"), "en"), { sets: 2, reps: "20-30 sec each side" });
  assert.deepEqual(newExerciseDose(text("1 × 45 sec hold"), "tr"), { sets: 1, reps: "45 sn" });
  assert.deepEqual(newExerciseDose(text("3 × 8 reps, 3 sec hold"), "en"), { sets: 3, reps: "8 reps, 3 sec hold" });
});

test("a dose that only the text states and nobody can read is shown word for word", () => {
  const text = (dose) => `**Goal:** Open the hip.\n\n**Sets × Reps:** ${dose}\n\n**Cues:**\n- Breathe.`;
  for (const dose of ["2-3 × 10", "AMRAP", "2 × 10, then 1 × 20 each side", "3 rounds of 8-10"]) {
    assert.equal(textDose(text(dose)), null);
    assert.equal(doseLine("en", ask(null, null, text(dose))), dose);
    assert.deepEqual([ask(null, null, text(dose)).units, ask(null, null, text(dose)).kind], [1, "free"]);
  }
  // The row's own sets and reps are the truth, and a clear one is read.
  assert.equal(doseLine("en", ask(2, "10 reps", text("2-3 × 10"))), "2 × 10 reps");
  assert.equal(doseLine("en", ask(3, null, text("2-3 × 10"))), "3 sets");
  assert.equal(doseLine("en", ask(null, null, text("2 × 45 sec hold"))), "2 × 45 sec");
  assert.equal(doseLine("en", ask(null, null, "**Goal:** Breathe.")), "At your own pace");
});

// ---------------------------------------------------------------------------
// An unfinished workout from before the fix

const NOW = Date.UTC(2026, 11, 25, 9);
const DAY = [
  { name: "Row", sets: 3, reps: "8-12 reps", instructions: null },
  { name: "Hip Flexor Stretch", sets: 1, reps: "20 secs hold each side", instructions: null },
  { name: "Pigeon", sets: 2, reps: "20-30 secs hold each side", instructions: null },
  { name: "Calf", sets: 2, reps: "30 sec each side", instructions: null },
];
const asks = DAY.map(exerciseAsk);
const print = dayFingerprint(DAY.map((e) => e.name));
// What the phone kept until then: a set of a "hold" was one tick, and nothing said how the sides were counted.
const oldUnits = [3, 1, 2, 4];
const oldRaw = (ticks, changes = {}) => {
  const session = { ...newSession(asks), id: "old", startedAt: NOW - 60e3, since: NOW - 60e3, lastTickAt: NOW - 30e3, changedAt: NOW - 30e3, ticks, ...changes };
  const raw = JSON.parse(serializeSession(session, print, { title: "Upper body", asks }));
  raw.day.asks.forEach((a, i) => {
    a.units = oldUnits[i];
    delete a.timedSides;
  });
  return JSON.stringify(raw);
};
const days = [{ title: "Upper body", print, asks }];

test("an unfinished workout from before the fix keeps its ticks", () => {
  // Three sets of rows, the stretch, one of two sets of the pigeon, one side of the calf.
  const { sessions, closed } = takeUp([{ dayNumber: 1, raw: oldRaw([3, 1, 1, 1]) }], days, NOW, () => "new");
  assert.deepEqual(closed, []);
  assert.deepEqual(sessions[0].ticks, [3, 2, 2, 1], "a set that was ticked is both sides");
  assert.deepEqual(parseStoredSession(oldRaw([3, 1, 2, 4]), print, asks).ticks, asks.map((a) => a.units), "a finished one stays finished");
  // Alişan renamed something meanwhile: the same on the way to the new day.
  const moved = [{ ...days[0], print: "4-other" }];
  assert.deepEqual(takeUp([{ dayNumber: 1, raw: oldRaw([3, 1, 1, 1]) }], moved, NOW, () => "new").sessions[0].ticks, [3, 2, 2, 1]);
});

test("the phone's old copy and another phone's new one become one, counted the same way", () => {
  const theirs = { ...newSession(asks), id: "theirs", startedAt: NOW - 50e3, since: NOW - 50e3, lastTickAt: NOW - 20e3, changedAt: NOW - 20e3, ticks: [1, 0, 0, 0] };
  const copy = { id: "theirs", program: "p", dayNumber: 1, changedAt: NOW - 20e3, raw: serializeSession(theirs, print, { title: "Upper body", asks }) };
  const met = meet([{ dayNumber: 1, raw: oldRaw([0, 1, 1, 0]) }], [copy], { days, finished: new Set(), unsent: new Map(), now: NOW });
  assert.equal(met.workouts.length, 1);
  assert.deepEqual(takeUp(met.workouts, days, NOW, () => "new").sessions[0].ticks, [1, 2, 2, 0]);
});

test("a workout of today is read back as it was, and a changed set count is still only a smaller or larger one", () => {
  const session = { ...newSession(asks), id: "a", startedAt: NOW, since: NOW, lastTickAt: NOW, changedAt: NOW, ticks: [1, 1, 3, 1] };
  const raw = serializeSession(session, print, { title: "Upper body", asks });
  assert.deepEqual(parseStoredSession(raw, print, asks).ticks, [1, 1, 3, 1]);
  const oneSet = DAY.map((e) => exerciseAsk({ ...e, sets: 1 }));
  assert.deepEqual(parseStoredSession(raw, print, oneSet).ticks, [1, 1, 2, 1]);
  const twice = DAY.map((e) => exerciseAsk({ ...e, sets: 2 }));
  assert.deepEqual(parseStoredSession(raw, print, twice).ticks, [1, 1, 3, 1], "one side of a stretch stays one side");
  // From reps to a time for each side and back: whole sets.
  assert.equal(ticksAs(2, { units: 3, timedSides: 1 }, { units: 6, timedSides: 2 }), 4);
  assert.equal(ticksAs(3, { units: 6, timedSides: 2 }, { units: 3, timedSides: 1 }), 2);
});
