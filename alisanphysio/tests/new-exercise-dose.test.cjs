/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { newExerciseDose, parseDose, MAX_SETS, DOSE_PRESETS } = require("../src/app/admin/editor/dose.ts");
const { textDose } = require("../src/lib/text-dose.ts");

const src = (p) => fs.readFileSync(path.join(__dirname, "../src", p), "utf8");
const lib = (value, label = "Sets × Reps") => `**Goal:** Better hips.\n\n**${label}:** ${value}\n\n**Cues:**\n- Stay tall.`;

test("no text, or text without the part: 3 × 10 in the programme's language", () => {
  for (const text of [null, undefined, "", "   ", "Goal: Strong back.\nCues:\n- Stay tall.", "Do 2 × 15 of these."]) {
    assert.deepEqual(newExerciseDose(text, "en"), { sets: 3, reps: "10 reps" }, String(text));
    assert.deepEqual(newExerciseDose(text, "tr"), { sets: 3, reps: "10 tekrar" }, String(text));
  }
});

test("a clear part is used, in the words the programme's language writes", () => {
  const cases = [
    ["2 × 15", { sets: 2, reps: "15 reps" }, { sets: 2, reps: "15 tekrar" }],
    ["1 × 15 reps/side", { sets: 1, reps: "15 reps each side" }, { sets: 1, reps: "15 tekrar her iki taraf" }],
    ["3 x 30 sec", { sets: 3, reps: "30 sec" }, { sets: 3, reps: "30 sn" }],
    ["3 X 2–3 min", { sets: 3, reps: "2-3 min" }, { sets: 3, reps: "2-3 dk" }],
    ["3 × 8-12 reps, 3 sec hold", { sets: 3, reps: "8-12 reps, 3 sec hold" }, { sets: 3, reps: "8-12 tekrar, 3 sn bekleme" }],
    ["2 sets × 8–12 reps per side.", { sets: 2, reps: "8-12 reps each side" }, { sets: 2, reps: "8-12 tekrar her iki taraf" }],
  ];
  for (const [text, en, tr] of cases) {
    assert.deepEqual(newExerciseDose(lib(text), "en"), en, text);
    assert.deepEqual(newExerciseDose(lib(text), "tr"), tr, text);
  }
});

test("the label in every spelling, Turkish too, with the dose on the next line", () => {
  assert.deepEqual(newExerciseDose(lib("2 × 12 tekrar", "Set × Tekrar"), "tr"), { sets: 2, reps: "12 tekrar" });
  assert.deepEqual(newExerciseDose(lib("2 × 12 tekrar", "Set × Tekrar"), "en"), { sets: 2, reps: "12 reps" });
  assert.deepEqual(newExerciseDose("Sets x Reps: 2 x 12", "en"), { sets: 2, reps: "12 reps" });
  assert.deepEqual(newExerciseDose("Sets × Reps\n2 × 12", "en"), { sets: 2, reps: "12 reps" });
});

test("anything that cannot be read cleanly is 3 × 10, never half of it", () => {
  for (const text of [
    "2-3 × 10", "2–3 sets × 10", "AMRAP", "3 × AMRAP", "3 × to failure", "10 reps", "15",
    "3 × 10 reps or 2 × 15 reps", "3 × 10, 2 × 30 sec", "3 × 10 reps\n2 × 30 sec", "3 × 10 reps, rest 60 sec",
    "0 × 10", `${MAX_SETS + 1} × 10`, "120 × 10", "3 × 0", "3 × 12-8", "3 × ",
  ]) {
    assert.deepEqual(newExerciseDose(lib(text), "en"), { sets: 3, reps: "10 reps" }, text);
    assert.equal(textDose(lib(text)), null, text);
  }
  // Two parts are two doses.
  assert.equal(textDose("Sets × Reps: 3 × 10\n\nSets × Reps: 2 × 15"), null);
});

test("parseDose reads back what was written, in both languages", () => {
  for (const text of ["2 × 15", "1 × 15 reps/side", "3 x 30 sec", "2 × 2-3 min each side", "3 × 8-12 reps, 3-5 sec hold", "AMRAP"]) {
    const read = textDose(lib(text));
    for (const lang of ["en", "tr"]) {
      const { reps } = newExerciseDose(lib(text), lang);
      const back = parseDose(reps);
      assert.notEqual(back.kind, "free", `${lang}: ${reps}`);
      assert.deepEqual(back, read ? read.dose : { kind: "reps", reps: "10", low: 10, high: 10, side: false });
    }
  }
});

test("only a new row from the editor's search gets it; 10 is not a preset", () => {
  assert.ok(!DOSE_PRESETS.some((p) => p.value === "10"));
  const search = src("app/admin/editor/add-exercise-search.tsx");
  assert.equal(search.match(/newExerciseDose\(/g).length, 2, "both branches of choose()");
  assert.doesNotMatch(search, /sets: null/);
  assert.match(src("app/admin/editor/exercise-list.tsx"), /<AddExerciseSearch[\s\S]{0,200}contentLang=\{contentLang\}/);
  // Never on load, save, copy, saved day insert, link or swap.
  const users = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(f.name) && fs.readFileSync(p, "utf8").includes("newExerciseDose(")) users.push(f.name);
    }
  };
  walk(path.join(__dirname, "../src"));
  assert.deepEqual(users.sort(), ["add-exercise-search.tsx", "dose.ts"]);
});
