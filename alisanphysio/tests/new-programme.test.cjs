/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const picks = require("../src/lib/saved-day-picks.ts");

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SRC = path.join(__dirname, "../src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");

const ex = (n, name, extra = {}) => ({
  id: id(900 + n), template_id: "x", name, sets: 3, reps: "8-12 reps", instructions: `Cues ${n}`,
  media_url: null, library_id: id(800 + n), order_index: n, ...extra,
});
const saved = [
  { id: id(1), title: "Upper body", source_label: "Deniz · Oct 2026", deleted_at: null, created_at: "", updated_at: "", exercises: [ex(2, "Row"), ex(1, "Press")] },
  { id: id(2), title: "Lower body", source_label: null, deleted_at: null, created_at: "", updated_at: "", exercises: [ex(3, "Squat")] },
  { id: id(3), title: "Mobility", source_label: null, deleted_at: null, created_at: "", updated_at: "", exercises: [] },
  { id: id(4), title: "Gone", source_label: null, deleted_at: "2026-11-01T00:00:00Z", created_at: "", updated_at: "", exercises: [] },
];

test("pick order is day order; picking again unpicks; blank days are their own entries", () => {
  let p = [];
  p = picks.togglePick(p, id(2));
  p = picks.togglePick(p, id(1));
  p = picks.addBlankPick(p);
  p = picks.togglePick(p, id(3));
  assert.deepEqual(p.map((x) => x.id), [id(2), id(1), null, id(3)]);
  assert.equal(new Set(p.map((x) => x.key)).size, 4, "every pick has its own key");
  p = picks.togglePick(p, id(1));
  assert.deepEqual(p.map((x) => x.id), [id(2), null, id(3)]);
  assert.equal(picks.pickNumber(p, id(3)), 3);
  assert.equal(picks.pickNumber(p, id(1)), null);
});

test("up / down / remove reorder the picked days; out-of-range moves change nothing", () => {
  let p = [id(1), id(2), id(3)].reduce((acc, x) => picks.togglePick(acc, x), []);
  p = picks.movePick(p, 2, -1);
  assert.deepEqual(p.map((x) => x.id), [id(1), id(3), id(2)]);
  assert.equal(picks.movePick(p, 0, -1), p);
  assert.equal(picks.movePick(p, 2, 1), p);
  p = picks.removePick(p, 0);
  assert.deepEqual(p.map((x) => x.id), [id(3), id(2)]);
});

test("the editor URL carries the ids in order (no names, no personal data) and reads back", () => {
  const p = picks.togglePick(picks.togglePick(picks.addBlankPick([]), id(2)), id(1));
  assert.equal(picks.picksToParam(p), `blank,${id(2)},${id(1)}`);
  assert.deepEqual(picks.parseDaysParam(`blank,${id(2)},${id(1)}`), ["blank", id(2), id(1)]);
  assert.deepEqual(picks.parseDaysParam(["junk,blank", "x"]), ["blank"], "unknown tokens are dropped, the first value wins");
  assert.deepEqual(picks.parseDaysParam(undefined), []);
  assert.equal(picks.parseDaysParam(Array(50).fill("blank").join(",")).length, 31, "capped");
});

test("the editor gets deep copies in pick order, blank days empty, missing saved days counted", () => {
  const { days, missing } = picks.daysFromPicks(["blank", id(1), id(9), id(2), id(4)], saved);
  assert.equal(missing, 2, "an unknown id and a deleted saved day are not opened");
  assert.deepEqual(days.map((d) => d.title), ["", "Upper body", "Lower body"]);
  assert.deepEqual(days[1].exercises.map((e) => e.name), ["Press", "Row"], "exercise order follows order_index");
  assert.equal(days[1].sourceTemplateId, id(1));
  assert.equal(days[0].sourceTemplateId, null);
  days[1].exercises[0].name = "Changed";
  assert.equal(saved[0].exercises[1].name, "Press", "a copy, never the saved day itself");
});

test("the new-programme page writes nothing until Save: it only links to the editor", () => {
  const chooser = read("app/admin/clients/[id]/programs/new/new-programme-chooser.tsx");
  assert.doesNotMatch(chooser, /from "@\/app\/admin\/(actions|template-actions)"|saveProgram|saveTemplate/);
  assert.match(chooser, /newProgramHref\([^)]*\{ copyFrom/);
  assert.match(chooser, /picksToParam\(/);
  const page = read("app/admin/clients/[id]/programs/new/page.tsx");
  assert.match(page, /parseDaysParam\(/);
  assert.match(page, /daysFromPicks\(/);
  // The old three-item menu is gone; the client page links to the new page.
  assert.equal(fs.existsSync(path.join(SRC, "app/admin/clients/[id]/new-program-menu.tsx")), false);
  assert.match(read("app/admin/clients/[id]/page.tsx"), /newProgramHref\(id, writing\)/);
  assert.match(read("app/admin/clients/[id]/client-overview.tsx"), /newProgramHref\(client\.id, null\)/);
  // The catalogue page keeps the client context: no Saved days tab while choosing for a client.
  assert.match(read("app/admin/programs/page.tsx"), /\.\.\.\(!clientId\s*\?/);
});
