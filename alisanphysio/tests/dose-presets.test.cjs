/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  parseDose,
  writeDose,
  toggleSide,
  pressedPreset,
  DOSE_PRESETS,
  presetLabel,
  displayDose,
} = require("../src/app/admin/editor/dose.ts");
const { t } = require("../src/lib/i18n.ts");

const key = (p) => (p ? `${p.kind}:${p.value}` : null);

test("parseDose: reps, with or without the word, any case, en/em dashes", () => {
  assert.deepEqual(parseDose("8-12"), { kind: "reps", reps: "8-12", low: 8, high: 12, side: false });
  assert.deepEqual(parseDose("8-12 reps"), { kind: "reps", reps: "8-12", low: 8, high: 12, side: false });
  assert.deepEqual(parseDose("8–12 Reps"), { kind: "reps", reps: "8-12", low: 8, high: 12, side: false });
  assert.deepEqual(parseDose("8 — 12 REP"), { kind: "reps", reps: "8-12", low: 8, high: 12, side: false });
  assert.deepEqual(parseDose("6-8 repst"), { kind: "reps", reps: "6-8", low: 6, high: 8, side: false });
  assert.deepEqual(parseDose("10"), { kind: "reps", reps: "10", low: 10, high: 10, side: false });
  assert.deepEqual(parseDose("  12  "), { kind: "reps", reps: "12", low: 12, high: 12, side: false });
});

test("parseDose: each side and /side are detected and removed from the value", () => {
  assert.deepEqual(parseDose("8-12 reps each side"), { kind: "reps", reps: "8-12", low: 8, high: 12, side: true });
  assert.deepEqual(parseDose("10 / side"), { kind: "reps", reps: "10", low: 10, high: 10, side: true });
  assert.deepEqual(parseDose("10/side"), { kind: "reps", reps: "10", low: 10, high: 10, side: true });
  assert.deepEqual(parseDose("8 Each Side"), { kind: "reps", reps: "8", low: 8, high: 8, side: true });
  // Turkish suffix (the old ed.chip.eachSide vocabulary).
  assert.deepEqual(parseDose("8-12 tekrar her iki taraf"), { kind: "reps", reps: "8-12", low: 8, high: 12, side: true });
});

test("parseDose: time in seconds and minutes, every spelling", () => {
  const sec = (time, low, high, side = false) => ({ kind: "time", time, unit: "sec", low, high, side });
  const min = (time, low, high, side = false) => ({ kind: "time", time, unit: "min", low, high, side });
  assert.deepEqual(parseDose("20-30 sec"), sec("20-30", 20, 30));
  assert.deepEqual(parseDose("20-30 secs"), sec("20-30", 20, 30));
  assert.deepEqual(parseDose("20-30 seconds"), sec("20-30", 20, 30));
  assert.deepEqual(parseDose("20-30 secs."), sec("20-30", 20, 30));
  assert.deepEqual(parseDose("20-30. secs each side"), sec("20-30", 20, 30, true));
  assert.deepEqual(parseDose("30sec"), sec("30", 30, 30));
  assert.deepEqual(parseDose("45 sn"), sec("45", 45, 45));
  assert.deepEqual(parseDose("3 minutes"), min("3", 3, 3));
  assert.deepEqual(parseDose("2-3 minutes"), min("2-3", 2, 3));
  assert.deepEqual(parseDose("2–3 mins"), min("2-3", 2, 3));
  assert.deepEqual(parseDose("3 min"), min("3", 3, 3));
  assert.deepEqual(parseDose("3 dk"), min("3", 3, 3));
});

test("parseDose: reps with a hold, and free text", () => {
  assert.deepEqual(parseDose("8 reps, 3 sec hold"), {
    kind: "reps_hold", reps: "8", low: 8, high: 8, hold: "3", holdUnit: "sec", side: false,
  });
  assert.deepEqual(parseDose("8-10 reps hold for 3-5 sec each side"), {
    kind: "reps_hold", reps: "8-10", low: 8, high: 10, hold: "3-5", holdUnit: "sec", side: true,
  });
  assert.deepEqual(parseDose("AMRAP"), { kind: "free", text: "AMRAP", side: false });
  assert.deepEqual(parseDose("to failure each side"), { kind: "free", text: "to failure", side: true });
  assert.deepEqual(parseDose(""), { kind: "free", text: "", side: false });
  assert.deepEqual(parseDose(null), { kind: "free", text: "", side: false });
  assert.equal(parseDose("8-12 each leg").kind, "free");
  assert.equal(parseDose("1.5 km").kind, "free");
});

test("the legacy strings light the right preset; anything else lights nothing", () => {
  assert.equal(key(pressedPreset("8-12")), "reps:8-12");
  assert.equal(key(pressedPreset("8-12 reps")), "reps:8-12");
  assert.equal(key(pressedPreset("8-12 reps each side")), "reps:8-12");
  assert.equal(key(pressedPreset("6-8 repst")), "reps:6-8");
  assert.equal(key(pressedPreset("20-30. secs each side")), "time:20-30 sec");
  assert.equal(key(pressedPreset("3 minutes")), "time:3 min");
  assert.equal(key(pressedPreset("2-3 minutes")), "time:2-3 min");
  assert.equal(key(pressedPreset("6")), "reps:6");
  assert.equal(key(pressedPreset("12–15")), "reps:12-15");
  for (const other of ["10", "8-10", "8 reps, 3 sec hold", "AMRAP", "", "45 sec", "3-4 min", "8-12 each leg", "8-12 reps to failure"]) {
    assert.equal(pressedPreset(other), null, other);
  }
});

test("writeDose: presets write plain hyphens, keep each side, in the programme's language", () => {
  const p = (kind, value) => DOSE_PRESETS.find((x) => x.kind === kind && x.value === value);
  assert.equal(writeDose(p("reps", "8-12"), { side: false, lang: "en" }), "8-12 reps");
  assert.equal(writeDose(p("reps", "8-12"), { side: true, lang: "en" }), "8-12 reps each side");
  assert.equal(writeDose(p("reps", "6"), { side: false, lang: "en" }), "6 reps");
  assert.equal(writeDose(p("time", "20-30 sec"), { side: false, lang: "en" }), "20-30 sec");
  assert.equal(writeDose(p("time", "2-3 min"), { side: true, lang: "en" }), "2-3 min each side");
  assert.equal(writeDose(p("reps", "8-12"), { side: true, lang: "tr" }), `8-12 tekrar ${t("tr", "ed.chip.eachSide")}`);
  assert.equal(writeDose(p("time", "30-45 sec"), { side: false, lang: "tr" }), "30-45 sn");
  assert.equal(writeDose(p("time", "3 min"), { side: false, lang: "tr" }), "3 dk");
  // What a preset writes lights that same preset again.
  for (const preset of DOSE_PRESETS) {
    for (const lang of ["en", "tr"]) {
      for (const side of [false, true]) {
        const text = writeDose(preset, { side, lang });
        assert.doesNotMatch(text, /[–—]/, text);
        assert.equal(key(pressedPreset(text)), `${preset.kind}:${preset.value}`, text);
        assert.equal(parseDose(text).side, side, text);
      }
    }
  }
});

test("the preset rows are the agreed ones, labelled with an en dash", () => {
  assert.deepEqual(DOSE_PRESETS.filter((x) => x.kind === "reps").map((x) => x.value), ["6", "6-8", "8-12", "12-15"]);
  assert.deepEqual(DOSE_PRESETS.filter((x) => x.kind === "time").map((x) => x.value), ["20-30 sec", "30-45 sec", "2-3 min", "3 min"]);
  assert.equal(presetLabel(DOSE_PRESETS[2], "en"), "8–12");
  assert.equal(presetLabel(DOSE_PRESETS.find((x) => x.value === "20-30 sec"), "en"), "20–30 sec");
  assert.equal(presetLabel(DOSE_PRESETS.find((x) => x.value === "2-3 min"), "tr"), "2–3 dk");
});

test("toggleSide adds or removes only the suffix and keeps the rest of the text", () => {
  assert.equal(toggleSide("8-12 reps", "en"), "8-12 reps each side");
  assert.equal(toggleSide("8-12 reps each side", "en"), "8-12 reps");
  assert.equal(toggleSide("20-30. secs each side", "en"), "20-30. secs");
  assert.equal(toggleSide("10 / side", "en"), "10");
  assert.equal(toggleSide("8 reps hold for 3 sec each side", "en"), "8 reps hold for 3 sec");
  assert.equal(toggleSide("AMRAP ", "en"), "AMRAP each side");
  assert.equal(toggleSide("", "en"), "each side");
  assert.equal(toggleSide("8-12 tekrar", "tr"), "8-12 tekrar her iki taraf");
  assert.equal(toggleSide("8-12 tekrar her iki taraf", "tr"), "8-12 tekrar");
  // A Turkish suffix is recognised (and removed) in an English programme too.
  assert.equal(toggleSide("8 her iki taraf", "en"), "8");
});

test("displayDose shows an en dash between numbers without changing the stored text", () => {
  assert.equal(displayDose("8-12 reps each side"), "8–12 reps each side");
  assert.equal(displayDose("20 - 30 sec"), "20–30 sec");
  assert.equal(displayDose("3-1-1 tempo"), "3–1–1 tempo");
  assert.equal(displayDose("pre-stretch"), "pre-stretch");
});
