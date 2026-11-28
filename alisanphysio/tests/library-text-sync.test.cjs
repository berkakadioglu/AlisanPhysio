/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const sync = require("../src/lib/library-sync.ts");

// Made-up ids only.
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ---------------------------------------------------------------------------
// Direction: which inline actions a row offers for its coaching text
// ---------------------------------------------------------------------------

test("text edited in this session that differs from the library offers one Save to library", () => {
  const entry = { default_instructions: "Goal: hold" };
  assert.equal(sync.textSyncState({ instructions: "Goal: hold longer", baseInstructions: "Goal: hold" }, entry), "edited");
  // A row added in this session (no loaded text) and then edited.
  assert.equal(sync.textSyncState({ instructions: "Mine", baseInstructions: undefined }, entry), "edited");
});

test("text that already differed when the editor loaded offers both directions, never a one-tap save", () => {
  const entry = { default_instructions: "Library cues" };
  assert.equal(sync.textSyncState({ instructions: "Copied from last month", baseInstructions: "Copied from last month" }, entry), "loaded");
  // Editing it and then typing it back to what loaded is still "loaded".
  assert.equal(sync.textSyncState({ instructions: "Copied from last month\n", baseInstructions: "Copied from last month" }, entry), "loaded");
});

test("same text, or an empty row, offers nothing (an empty row never wipes the library)", () => {
  const entry = { default_instructions: "Goal: hold\n* Ribs down" };
  assert.equal(sync.textSyncState({ instructions: "Goal: hold\r\n* Ribs down\n\n", baseInstructions: "x" }, entry), "same");
  for (const instructions of [null, "", "  \n "]) {
    assert.equal(sync.textSyncState({ instructions, baseInstructions: "Loaded" }, entry), "same");
  }
});

// ---------------------------------------------------------------------------
// Propagation scope: saved-day rows that still hold the OLD library text
// ---------------------------------------------------------------------------

test("only saved-day rows whose text equals the old library text (whitespace-normalized) are updated", () => {
  const rows = [
    { id: id(1), template_id: "T1", instructions: "Old  cues\nline two" },
    { id: id(2), template_id: "T2", instructions: " Old cues line two " },
    { id: id(3), template_id: "T3", instructions: "Their own version" },
    { id: id(4), template_id: "T3", instructions: null },
  ];
  const plan = sync.planSavedDayPropagation("Old cues\r\nline two", rows);
  assert.deepEqual(plan.updateIds, [id(1), id(2)]);
  assert.deepEqual(plan.previous, [
    { id: id(1), instructions: "Old  cues\nline two" },
    { id: id(2), instructions: " Old cues line two " },
  ]);
  assert.deepEqual({ total: plan.total, updated: plan.updated, kept: plan.kept }, { total: 3, updated: 2, kept: 1 });
});

test("a library without text updates the saved-day rows that are empty too", () => {
  const rows = [
    { id: id(1), template_id: "T1", instructions: null },
    { id: id(2), template_id: "T2", instructions: "  " },
    { id: id(3), template_id: "T3", instructions: "Own" },
  ];
  const plan = sync.planSavedDayPropagation(null, rows);
  assert.deepEqual(plan.updateIds, [id(1), id(2)]);
  assert.deepEqual({ total: plan.total, updated: plan.updated, kept: plan.kept }, { total: 3, updated: 2, kept: 1 });
  assert.deepEqual(sync.planSavedDayPropagation("x", []), { updateIds: [], previous: [], total: 0, updated: 0, kept: 0 });
});

// ---------------------------------------------------------------------------
// Server actions over a small in-memory PostgREST stand-in
// ---------------------------------------------------------------------------

function makeDb({ library = [], exercises = [], templates = [], dayRows = [], fail = {} } = {}) {
  const log = [];
  const db = {
    library: structuredClone(library),
    exercises: structuredClone(exercises),
    templates: structuredClone(templates),
    dayRows: structuredClone(dayRows),
  };
  const plainCols = (cols) => (cols ?? "").split(",").map((c) => c.trim()).filter((c) => c && !/[()!]/.test(c));
  const templateOf = (row) => db.templates.find((tp) => tp.id === row.template_id);
  const valueOf = (row, key) =>
    key.startsWith("day_templates.") ? (templateOf(row)?.[key.slice("day_templates.".length)] ?? null) : (row[key] ?? null);
  const matches = (row, [op, key, value]) =>
    op === "in" ? value.includes(valueOf(row, key)) : valueOf(row, key) === value;
  const out = (q) => (row) => {
    const cols = plainCols(q.cols);
    return cols.length ? Object.fromEntries(cols.map((c) => [c, row[c] ?? null])) : { ...row };
  };
  const result = (q, rows) => {
    const sliced = q.range ? rows.slice(q.range[0], q.range[1] + 1) : rows;
    if (q.single) return { data: sliced[0] ? out(q)(sliced[0]) : null, error: null };
    return { data: sliced.map(out(q)), error: null };
  };
  const tables = { exercise_library: "library", exercises: "exercises", day_template_exercises: "dayRows" };

  function run(q) {
    log.push(q);
    const key = tables[q.table];
    if (!key) return { data: null, error: { message: `unexpected table ${q.table}` } };
    const failure = fail[`${q.table}:${q.op}`];
    if (failure) return { data: null, error: failure };
    let rows = db[key].filter((r) => q.filters.every((f) => matches(r, f)));
    if (q.table === "day_template_exercises" && /day_templates!inner/.test(q.cols ?? "")) rows = rows.filter(templateOf);
    if (q.op === "update") for (const row of rows) Object.assign(row, q.payload);
    return result(q, rows);
  }

  function from(table) {
    const q = { table, op: "select", cols: null, filters: [], range: null, single: false, payload: null };
    const b = {
      select(cols) { q.cols = cols; return b; },
      update(payload) { q.op = "update"; q.payload = payload; return b; },
      insert() { q.op = "insert"; return b; },
      delete() { q.op = "delete"; return b; },
      eq(k, v) { q.filters.push(["eq", k, v]); return b; },
      is(k, v) { q.filters.push(["is", k, v]); return b; },
      in(k, v) { q.filters.push(["in", k, v]); return b; },
      order() { return b; },
      range(a, z) { q.range = [a, z]; return b; },
      returns() { return b; },
      maybeSingle() { q.single = true; return b; },
      single() { q.single = true; return b; },
      then(ok, ko) { return Promise.resolve(run(q)).then(ok, ko); },
    };
    return b;
  }
  return { client: { from }, db, log };
}

let fake = null;
const original = Module._load;
Module._load = function (request, parent, main) {
  if (request === "@/lib/admin-auth") return { requireStaff: async () => ({ supabase: fake.client }) };
  if (request === "@/lib/i18n-server") return { getLang: async () => "en" };
  if (request === "next/cache") return { revalidatePath: () => {} };
  return original.call(this, request, parent, main);
};
const actions = require("../src/app/admin/library-actions.ts");
Module._load = original;

const quiet = (fn) => async () => {
  const log = console.error;
  console.error = () => {};
  try {
    await fn();
  } finally {
    console.error = log;
  }
};

const L = id(50);
const T = (n) => id(200 + n);
function fixture() {
  return {
    library: [{ id: L, name: "Plank", default_instructions: "Old cues", youtube_url: null }],
    exercises: [
      { id: id(1), program_id: id(100), library_id: L, instructions: "Old cues" }, // a client programme row
    ],
    templates: [
      { id: T(1), deleted_at: null },
      { id: T(2), deleted_at: null },
      { id: T(3), deleted_at: null },
      { id: T(4), deleted_at: "2026-11-01T00:00:00.000Z" }, // recently deleted: not counted, not touched
    ],
    dayRows: [
      { id: id(11), template_id: T(1), library_id: L, instructions: "Old cues" },
      { id: id(12), template_id: T(2), library_id: L, instructions: "Old  cues " },
      { id: id(13), template_id: T(3), library_id: L, instructions: "Their own" },
      { id: id(14), template_id: T(4), library_id: L, instructions: "Old cues" },
      { id: id(15), template_id: T(1), library_id: id(51), instructions: "Old cues" }, // another entry
    ],
  };
}

test("Save to library: the entry, then ONE update of the matching saved-day rows; client programmes untouched", quiet(async () => {
  fake = makeDb(fixture());
  const res = await actions.saveLibraryText({ id: L, text: "New cues" });
  assert.equal(res.ok, true, res.error);
  assert.deepEqual(
    { previous: res.previous, next: res.next, total: res.total, updated: res.updated, kept: res.kept },
    { previous: "Old cues", next: "New cues", total: 3, updated: 2, kept: 1 },
  );
  assert.deepEqual(res.rows, [
    { id: id(11), instructions: "Old cues" },
    { id: id(12), instructions: "Old  cues " },
  ]);
  assert.equal(fake.db.library[0].default_instructions, "New cues");
  const byId = Object.fromEntries(fake.db.dayRows.map((r) => [r.id, r.instructions]));
  assert.deepEqual(byId, {
    [id(11)]: "New cues",
    [id(12)]: "New cues",
    [id(13)]: "Their own",
    [id(14)]: "Old cues",
    [id(15)]: "Old cues",
  });
  assert.equal(fake.db.exercises[0].instructions, "Old cues");
  const writes = fake.log.filter((q) => q.op !== "select");
  assert.deepEqual(writes.map((q) => q.table), ["exercise_library", "day_template_exercises"]);
  const rowUpdate = writes[1];
  assert.deepEqual(rowUpdate.filters.find((f) => f[0] === "in"), ["in", "id", [id(11), id(12)]]);
  assert.ok(!fake.log.some((q) => q.table === "exercises"), "client programme rows are never read or written");
}));

test("Undo restores the library text and exactly the changed saved-day rows, by id", quiet(async () => {
  fake = makeDb(fixture());
  const saved = await actions.saveLibraryText({ id: L, text: "New cues" });
  // A saved day edited after the save keeps that later edit.
  fake.db.dayRows.find((r) => r.id === id(12)).instructions = "Edited later";
  const res = await actions.undoLibraryText({ id: L, previous: saved.previous, text: saved.next, rows: saved.rows });
  assert.equal(res.ok, true, res.error);
  assert.equal(fake.db.library[0].default_instructions, "Old cues");
  const byId = Object.fromEntries(fake.db.dayRows.map((r) => [r.id, r.instructions]));
  assert.equal(byId[id(11)], "Old cues");
  assert.equal(byId[id(12)], "Edited later");
  assert.equal(byId[id(13)], "Their own");
  assert.equal(byId[id(14)], "Old cues");
  for (const q of fake.log.filter((x) => x.table === "day_template_exercises" && x.op === "update").slice(1)) {
    assert.ok(q.filters.some((f) => f[0] === "in" && f[1] === "id"), "undo writes by id");
    assert.ok(q.filters.some((f) => f[0] === "eq" && f[1] === "instructions" && f[2] === "New cues"), "only rows still holding the saved text");
  }
}));

test("no saved day uses the exercise: only the library changes", quiet(async () => {
  fake = makeDb({ ...fixture(), dayRows: [] });
  const res = await actions.saveLibraryText({ id: L, text: "New cues" });
  assert.equal(res.ok, true);
  assert.deepEqual({ total: res.total, updated: res.updated, kept: res.kept, rows: res.rows }, { total: 0, updated: 0, kept: 0, rows: [] });
  assert.deepEqual(fake.log.filter((q) => q.op === "update").map((q) => q.table), ["exercise_library"]);
}));

test("blank text, a bad id or a missing entry writes nothing", quiet(async () => {
  fake = makeDb(fixture());
  for (const input of [{ id: L, text: "  \n" }, { id: "nope", text: "x" }, { id: id(99), text: "x" }]) {
    const res = await actions.saveLibraryText(input);
    assert.equal(res.ok, false);
  }
  assert.equal(fake.log.filter((q) => q.op === "update").length, 0);
}));

test("a failed saved-day update puts the library text back and reports an error", quiet(async () => {
  fake = makeDb({ ...fixture(), fail: { "day_template_exercises:update": { message: "boom" } } });
  const res = await actions.saveLibraryText({ id: L, text: "New cues" });
  assert.equal(res.ok, false);
  assert.equal(fake.db.library[0].default_instructions, "Old cues");
}));
