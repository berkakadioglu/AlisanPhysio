/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { planLibraryEdit } = require("../src/lib/library-edit.ts");
const { videoFieldCopy, scopeKeyOf } = require("../src/app/admin/editor/video-field.ts");
const { t } = require("../src/lib/i18n.ts");

const SRC = path.join(__dirname, "../src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");

// Made-up ids only.
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const E = id(50);

const row = (key, name, library_id, extra = {}) => ({
  key,
  name,
  sets: 3,
  reps: "8–12",
  instructions: "Mine",
  media_url: null,
  library_id,
  saveToLibrary: false,
  ...extra,
});

const saved = (over = {}) => ({
  id: E,
  name: "Dead bug",
  youtube_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  default_instructions: "Goal: ribs down",
  category_ids: [id(7)],
  ...over,
});

// ---------------------------------------------------------------------------
// "Edit in library" save: overlay patch + renaming the linked rows of the day
// ---------------------------------------------------------------------------

test("rows linked to the entry that still carry its OLD name take the new name and stay linked", () => {
  const rows = [
    row("a", "Bug", E),
    row("b", "  Bug ", E, { media_url: "https://youtu.be/SCVCLChPQFY" }),
    row("c", "Bug (slow)", E), // linked, but a name of its own: kept
    row("d", "Bug", id(51)), // another entry: untouched
    row("e", "Bug", null), // unlinked: untouched
  ];
  const plan = planLibraryEdit(rows, { id: E, name: "Bug" }, saved());
  assert.deepEqual(
    plan.rows.map((r) => [r.key, r.name, r.library_id]),
    [
      ["a", "Dead bug", E],
      ["b", "Dead bug", E],
      ["c", "Bug (slow)", E],
      ["d", "Bug", id(51)],
      ["e", "Bug", null],
    ],
  );
  assert.equal(plan.renamed, 2);
  // Only the name changes; everything else on the row is the coach's.
  assert.deepEqual({ ...plan.rows[1], name: "  Bug " }, rows[1]);
  // The input is never mutated.
  assert.equal(rows[0].name, "Bug");
});

test("nothing to rename keeps the same array (the editor is not marked as changed)", () => {
  const rows = [row("a", "Dead bug", E), row("b", "Plank", id(51))];
  const same = planLibraryEdit(rows, { id: E, name: "Dead bug" }, saved());
  assert.equal(same.rows, rows);
  assert.equal(same.renamed, 0);
  const none = planLibraryEdit(rows, { id: E, name: "Bug" }, saved());
  assert.equal(none.rows, rows, "no row carries the old name");
  assert.equal(planLibraryEdit([], { id: E, name: "Bug" }, saved()).rows.length, 0);
});

test("the overlay patch is exactly what the server saved (normalized video, text, categories, name)", () => {
  const plan = planLibraryEdit([], { id: E, name: "Bug" }, saved({ youtube_url: null, default_instructions: null, category_ids: [] }));
  assert.deepEqual(plan.patch, { name: "Dead bug", youtube_url: null, default_instructions: null, category_ids: [] });
  const full = planLibraryEdit([], { id: E, name: "Bug" }, saved());
  assert.deepEqual(full.patch, {
    name: "Dead bug",
    youtube_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    default_instructions: "Goal: ribs down",
    category_ids: [id(7)],
  });
  // A copy: patching the overlay never shares the server's array.
  const s = saved();
  assert.notEqual(planLibraryEdit([], { id: E, name: "Bug" }, s).patch.category_ids, s.category_ids);
});

// ---------------------------------------------------------------------------
// The video field's label and helper on a linked row
// ---------------------------------------------------------------------------

test("library has a video: 'Change video' with the scope's replace-or-only helper", () => {
  const expected = { client: "ed.video.changeHintClient", programme: "ed.video.changeHintProgramme", savedDay: "ed.video.changeHintSavedDay" };
  for (const [scope, hint] of Object.entries(expected)) {
    for (const hasNote of [false, true]) {
      assert.deepEqual(videoFieldCopy({ libraryHasVideo: true, scope, busy: false, hasNote }), { label: "ed.video.changeLabel", hint });
    }
  }
  assert.match(t("en", "ed.video.changeHintSavedDay"), /only for this saved day/);
  assert.match(t("en", "ed.video.changeHintProgramme"), /only for this program\.$/);
  assert.match(t("en", "ed.video.changeHintClient"), /only for this client/);
  assert.equal(t("en", "ed.video.changeLabel"), "Change video");
});

test("busy and the first-video states keep their wording", () => {
  for (const scope of ["client", "programme", "savedDay"]) {
    assert.deepEqual(videoFieldCopy({ libraryHasVideo: true, scope, busy: true, hasNote: false }), { label: "ed.video.changeLabel", hint: "ed.video.saving" });
    assert.deepEqual(videoFieldCopy({ libraryHasVideo: false, scope, busy: false, hasNote: false }), { label: "ed.video.addLabel", hint: "ed.video.addHint" });
    assert.deepEqual(videoFieldCopy({ libraryHasVideo: false, scope, busy: false, hasNote: true }), { label: "ed.video.addLabel", hint: "ed.video.pasteHint" });
    assert.deepEqual(videoFieldCopy({ libraryHasVideo: false, scope, busy: true, hasNote: true }), { label: "ed.video.addLabel", hint: "ed.video.saving" });
  }
  assert.deepEqual([scopeKeyOf("client"), scopeKeyOf("programme"), scopeKeyOf("savedDay")], ["Client", "Programme", "SavedDay"]);
});

test("every key the video field and the dialog use exists in English and Turkish", () => {
  const keys = new Set(["ed.video.editLibrary", "ed.video.editLibraryUpdated"]);
  for (const scope of ["client", "programme", "savedDay"]) {
    for (const libraryHasVideo of [true, false]) {
      for (const busy of [true, false]) {
        for (const hasNote of [true, false]) {
          const copy = videoFieldCopy({ libraryHasVideo, scope, busy, hasNote });
          keys.add(copy.label);
          keys.add(copy.hint);
        }
      }
    }
  }
  for (const key of keys) {
    for (const lang of ["en", "tr"]) assert.notEqual(t(lang, key), key, `${key} (${lang})`);
    assert.notEqual(t("tr", key), t("en", key), `${key} is translated`);
  }
});

// ---------------------------------------------------------------------------
// Static checks: the row opens the dialog in place, the dialog is a real modal
// ---------------------------------------------------------------------------

test("the editor row no longer opens the library in a new tab", () => {
  const src = read("app/admin/editor/exercise-row.tsx");
  assert.doesNotMatch(src, /target="_blank"/);
  assert.doesNotMatch(src, /libraryEntryHref/);
  assert.doesNotMatch(src, /\bExternalLink\b/);
  assert.doesNotMatch(src, /"ed\.video\.openLibrary"/);
  assert.match(src, /t\("ed\.video\.editLibrary"\)/);
  // The label / helper come from the tested helper, not inline wording.
  assert.match(src, /videoFieldCopy\(/);
  assert.doesNotMatch(src, /"ed\.video\.overrideLabel(?:Generic)?"\)\s*\n?\s*:\s*t\("ed\.video\.addLabel"\)/);
});

test("the library dialog is a modal: role, aria-modal, label, Escape, Tab trap, focus return", () => {
  const src = read("app/admin/library/exercise-dialog.tsx");
  assert.match(src, /role="dialog"/);
  assert.match(src, /aria-modal="true"/);
  assert.match(src, /aria-labelledby=\{titleId\}/);
  assert.match(src, /"Escape"/);
  assert.match(src, /"Tab"/);
  assert.match(src, /stopPropagation\(\)/, "Esc never reaches the editor row behind it");
  assert.match(src, /createPortal\(/);
  assert.match(src, /returnFocus/);
  // Delete only when the caller offers it.
  assert.match(src, /onDeleted &&/);
  // Tokens only: text on the solid fill is the solid-fg token.
  assert.doesNotMatch(src, /text-white|bg-white|bg-black|#[0-9a-fA-F]{3,6}\b/);
  assert.match(src, /bg-brand-solid[^"]*text-brand-solid-fg/);
});

test("one dialog for the library page and the editor; the editor never offers Delete", () => {
  const manager = read("app/admin/library/library-manager.tsx");
  assert.match(manager, /from "\.\/exercise-dialog"/);
  assert.doesNotMatch(manager, /function ExerciseModal/);
  assert.match(manager, /onDeleted=/, "the library page keeps Delete");
  const list = read("app/admin/editor/exercise-list.tsx");
  assert.match(list, /from "\.\.\/library\/exercise-dialog"/);
  const jsx = list.slice(list.indexOf("<ExerciseDialog"));
  const block = jsx.slice(0, jsx.indexOf("/>"));
  assert.ok(block.length > 0, "the list renders the dialog");
  assert.doesNotMatch(block, /onDeleted/);
  assert.match(list, /planLibraryEdit\(/);
  assert.match(list, /"ed\.video\.editLibraryUpdated"/);
  assert.match(list, /router\.refresh\(\)/);
});

test("the ?edit= deep link still opens the dialog on the library page", () => {
  const page = read("app/admin/library/page.tsx");
  assert.match(page, /initialEditId/);
  const manager = read("app/admin/library/library-manager.tsx");
  assert.match(manager, /initialEditId/);
  assert.match(manager, /searchParams\.delete\("edit"\)/);
});

// ---------------------------------------------------------------------------
// updateLibraryExercise returns what it saved
// ---------------------------------------------------------------------------

function makeDb(library) {
  const db = { library: structuredClone(library), map: [] };
  const log = [];
  function from(table) {
    const q = { table, op: "select", payload: null, filters: [] };
    const b = {
      select() { return b; },
      update(payload) { q.op = "update"; q.payload = payload; return b; },
      insert(payload) { q.op = "insert"; q.payload = payload; return b; },
      delete() { q.op = "delete"; return b; },
      eq(k, v) { q.filters.push([k, v]); return b; },
      maybeSingle() { return b; },
      single() { return b; },
      then(ok, ko) {
        log.push(q);
        const match = (r) => q.filters.every(([k, v]) => r[k] === v);
        if (q.table === "exercise_library" && q.op === "update") {
          for (const r of db.library.filter(match)) Object.assign(r, q.payload);
        } else if (q.table === "exercise_category_map" && q.op === "delete") {
          db.map = db.map.filter((r) => !match(r));
        } else if (q.table === "exercise_category_map" && q.op === "insert") {
          db.map.push(...q.payload);
        }
        return Promise.resolve({ data: null, error: null }).then(ok, ko);
      },
    };
    return b;
  }
  return { client: { from }, db, log };
}

let fake = null;
let staffChecks = 0;
const original = Module._load;
Module._load = function (request, parent, main) {
  if (request === "@/lib/admin-auth") {
    return {
      requireStaff: async () => {
        staffChecks += 1;
        return { supabase: fake.client };
      },
    };
  }
  if (request === "@/lib/i18n-server") return { getLang: async () => "en" };
  if (request === "next/cache") return { revalidatePath: () => {} };
  return original.call(this, request, parent, main);
};
const actions = require("../src/app/admin/library-actions.ts");
Module._load = original;

test("updateLibraryExercise is staff-gated, validates, and returns the values it wrote", async () => {
  fake = makeDb([{ id: E, name: "Bug", youtube_url: null, default_instructions: null }]);
  staffChecks = 0;
  const res = await actions.updateLibraryExercise({
    id: E,
    name: "  Dead bug ",
    youtubeUrl: " https://youtu.be/dQw4w9WgXcQ?t=3 ",
    defaultInstructions: "  Goal: ribs down \n",
    categoryIds: [id(7), id(7), "", id(8)],
  });
  assert.equal(staffChecks, 1);
  assert.equal(res.ok, true, res.error);
  assert.deepEqual(res.saved, {
    id: E,
    name: "Dead bug",
    youtube_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    default_instructions: "Goal: ribs down",
    category_ids: [id(7), id(8)],
  });
  assert.deepEqual(
    { name: fake.db.library[0].name, youtube_url: fake.db.library[0].youtube_url, default_instructions: fake.db.library[0].default_instructions },
    { name: "Dead bug", youtube_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", default_instructions: "Goal: ribs down" },
  );
  assert.deepEqual(fake.db.map.map((r) => r.category_id), [id(7), id(8)]);

  // Cleared video and text come back as null.
  const cleared = await actions.updateLibraryExercise({ id: E, name: "Dead bug", youtubeUrl: " ", defaultInstructions: "" });
  assert.equal(cleared.ok, true);
  assert.deepEqual(cleared.saved, { id: E, name: "Dead bug", youtube_url: null, default_instructions: null, category_ids: [] });

  // Invalid input writes nothing.
  const before = fake.log.length;
  for (const input of [
    { id: E, name: "  ", youtubeUrl: "", defaultInstructions: "" },
    { id: E, name: "Bug", youtubeUrl: "https://vimeo.com/1", defaultInstructions: "" },
  ]) {
    const bad = await actions.updateLibraryExercise(input);
    assert.equal(bad.ok, false);
  }
  assert.equal(fake.log.length, before);
});
