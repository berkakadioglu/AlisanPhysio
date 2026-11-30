/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const lib = require("../src/lib/programmes-library.ts");

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SRC = path.join(__dirname, "../src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");

test("the URL picks the starting point: from, then saved days, then blank, else the chooser", () => {
  assert.deepEqual(lib.libraryNewMode({}), { kind: "chooser" });
  assert.deepEqual(lib.libraryNewMode({ start: "blank" }), { kind: "blank" });
  assert.deepEqual(lib.libraryNewMode({ start: "other" }), { kind: "chooser" });
  assert.deepEqual(lib.libraryNewMode({ days: `${id(1)},blank` }), { kind: "days", tokens: [id(1), "blank"] });
  assert.deepEqual(lib.libraryNewMode({ days: "junk" }), { kind: "chooser" }, "no valid saved day: back to the chooser, as on the client page");
  assert.deepEqual(lib.libraryNewMode({ days: id(1), start: "blank" }), { kind: "days", tokens: [id(1)] });
  assert.deepEqual(lib.libraryNewMode({ from: id(7), days: id(1), start: "blank" }), { kind: "from", id: id(7) });
  assert.deepEqual(lib.libraryNewMode({ from: [id(7), id(8)] }), { kind: "from", id: id(7) }, "the first value wins");
  assert.deepEqual(lib.libraryNewMode({ from: "not-an-id" }), { kind: "from", id: null }, "a malformed id is a 404, not the chooser");
  assert.deepEqual(lib.libraryNewMode({ from: "" }), { kind: "chooser" });
  assert.equal(lib.libraryEditorKey({ kind: "from", id: id(7) }), `from:${id(7)}`);
  assert.notEqual(lib.libraryEditorKey({ kind: "days", tokens: [id(1)] }), lib.libraryEditorKey({ kind: "blank" }));
});

test("the copy's title is empty when the client programme is only named after its month", () => {
  assert.equal(lib.libraryTitle("November 2026", "2026-11-01"), "");
  assert.equal(lib.libraryTitle("  kasım 2026 ", "2026-11-01"), "", "either language, any case or spacing");
  assert.equal(lib.libraryTitle("Kasım 2026", "2026-11-01"), "");
  assert.equal(lib.libraryTitle("November 2026", "2026-12-01"), "November 2026", "another month's name is a real title");
  assert.equal(lib.libraryTitle(" Post-op knee block ", "2026-11-01"), "Post-op knee block");
  assert.equal(lib.libraryTitle("November 2026 · Mobility", "2026-11-01"), "November 2026 · Mobility");
  assert.equal(lib.libraryTitle(null, "2026-11-01"), "");
});

const clients = [
  { id: id(1), full_name: "Zeynep Kaya" },
  { id: id(2), full_name: "Ayşe Yılmaz" },
  { id: id(3), full_name: "Işıl Demir" },
  { id: id(4), full_name: "No Programmes" },
  { id: id(5), full_name: null },
];
const day = (title, order_index) => ({ title, order_index });
const programmes = [
  { id: id(21), client_id: id(2), title: "October 2026", month_start_date: "2026-10-01", program_days: [day("Lower", 1), day("Upper", 0)] },
  { id: id(22), client_id: id(2), title: "Knee return", month_start_date: "2026-11-01", program_days: [day("Mobility", 0), day(" ", 1), day(null, 2)] },
  { id: id(23), client_id: id(1), title: "September 2026", month_start_date: "2026-09-01", program_days: [] },
  { id: id(24), client_id: id(3), title: "Eylül 2026", month_start_date: "2026-09-01", program_days: null },
  { id: id(25), client_id: id(5), title: "Ağustos 2026", month_start_date: "2026-08-01", program_days: [day("Core", 0)] },
  // A staff member's own "Personal Exercises" (not in the client list) is never offered.
  { id: id(26), client_id: id(99), title: "Personal Exercises", month_start_date: "2026-11-01", program_days: [] },
];

test("chooser rows: clients with programmes only, by name, programmes newest first with day titles", () => {
  const rows = lib.sourceClientRows(clients, programmes, "en");
  assert.deepEqual(rows.map((r) => r.name), ["Ayşe Yılmaz", "Işıl Demir", "Unnamed client", "Zeynep Kaya"]);
  assert.ok(!rows.some((r) => r.programmes.some((p) => p.id === id(26))), "a non-client's programme is dropped");
  const ayse = rows[0];
  assert.deepEqual(ayse.programmes.map((p) => p.id), [id(22), id(21)], "newest month first");
  assert.equal(ayse.detail, "2 programmes · latest November 2026");
  assert.deepEqual(ayse.programmes[0], { id: id(22), month: "November 2026", title: "Knee return", summary: "3 days · Mobility" });
  assert.deepEqual(ayse.programmes[1], { id: id(21), month: "October 2026", title: null, summary: "2 days · Upper · Lower" }, "day order, month-only title hidden");
  assert.equal(rows[1].programmes[0].summary, "0 days");
  assert.equal(rows[3].detail, "1 programme · latest September 2026");
});

test("chooser rows in Turkish: Turkish collation, months and counts", () => {
  const rows = lib.sourceClientRows(clients, programmes, "tr");
  assert.deepEqual(rows.map((r) => r.name), ["Ayşe Yılmaz", "Işıl Demir", "İsimsiz danışan", "Zeynep Kaya"]);
  assert.equal(rows[0].detail, "2 program · en son Kasım 2026");
  assert.equal(rows[0].programmes[1].summary, "2 gün · Upper · Lower");
  assert.equal(rows[1].programmes[0].title, null, "a Turkish month name is a month-only title too");
});

test("client search ignores case, accents and Turkish dotted / dotless i; every word must match", () => {
  const rows = lib.sourceClientRows(clients, programmes, "en");
  const names = (q) => lib.visibleSourceClients(rows, q).visible.map((r) => r.name);
  assert.deepEqual(names("ayse"), ["Ayşe Yılmaz"]);
  assert.deepEqual(names("AYŞE"), ["Ayşe Yılmaz"]);
  assert.deepEqual(names("isil"), ["Işıl Demir"]);
  assert.deepEqual(names("IŞIL"), ["Işıl Demir"]);
  assert.deepEqual(names("yilmaz ay"), ["Ayşe Yılmaz"]);
  assert.deepEqual(names("  kaya  "), ["Zeynep Kaya"]);
  assert.deepEqual(names("nobody"), []);
  assert.equal(lib.nameSearchKey("  İSTANBUL   Çağrı "), "istanbul cagri");
});

test("without a search the list is capped; Show all lists every client", () => {
  const many = Array.from({ length: 13 }, (_, i) => ({ name: `Client ${i + 1}` }));
  const capped = lib.visibleSourceClients(many, "");
  assert.equal(capped.visible.length, lib.SOURCE_CLIENTS_SHOWN);
  assert.equal(capped.hidden, 13 - lib.SOURCE_CLIENTS_SHOWN);
  assert.deepEqual(lib.visibleSourceClients(many, "", true), { visible: many, hidden: 0 });
  assert.deepEqual(lib.visibleSourceClients(many, "client 1"), { visible: many.filter((c) => c.name.includes("Client 1")), hidden: 0 });
  assert.deepEqual(lib.visibleSourceClients(many.slice(0, 3), ""), { visible: many.slice(0, 3), hidden: 0 });
});

test("the programme loader pages past Supabase's row cap, client programmes only, newest first", async () => {
  const calls = [];
  const db = { from(table) {
    let start;
    return {
      select(cols) { calls.push(["select", table, cols]); return this; },
      eq(key, value) { calls.push(["eq", key, value]); return this; },
      order(key, options) { calls.push(["order", key, options]); return this; },
      range(a) { start = a; return this; },
      async returns() {
        const n = start === 0 ? 1000 : 2;
        return { data: Array.from({ length: n }, (_, i) => ({ id: String(start + i), client_id: "c", title: "", month_start_date: "2026-11-01", program_days: [] })), error: null };
      },
    };
  } };
  const rows = await lib.loadSourceProgrammes(db);
  assert.equal(rows.length, 1002);
  assert.ok(calls.some(([k, key, value]) => k === "eq" && key === "kind" && value === "client"));
  assert.ok(calls.some(([k, key, options]) => k === "order" && key === "month_start_date" && options.ascending === false));
  assert.ok(calls.some(([k, , cols]) => k === "select" && /program_days\(title, order_index\)/.test(cols)));
  const failed = { from() { return { select() { return this; }, eq() { return this; }, order() { return this; }, range() { return this; }, returns: async () => ({ data: null, error: { message: "offline" } }) }; } };
  await assert.rejects(lib.loadSourceProgrammes(failed));
});

test("the library page writes nothing until Save and copies a client programme without its notes", () => {
  const page = read("app/admin/programs/new/page.tsx");
  const chooser = read("app/admin/programs/new/library-chooser.tsx");
  const picker = read("app/admin/programs/new/client-programme-picker.tsx");
  for (const source of [page, chooser, picker]) {
    assert.doesNotMatch(source, /from "@\/app\/admin\/(actions|template-actions|programs\/actions)"|saveProgram|saveTemplate|\.insert\(|\.update\(|\.rpc\(/);
  }
  assert.match(page, /requireStaff\(\)/);
  // ?from: a client programme only (a catalogue / unknown / malformed id is a 404).
  assert.match(page, /\.eq\("kind", "client"\)\s*\.eq\("id", mode\.id\)/);
  assert.match(page, /if \(!mode\.id\) notFound\(\)/);
  assert.match(page, /if \(!found\.data\) notFound\(\)/);
  // The days as ?copyFrom copies them (saved-day links kept), notes empty, the title rule.
  assert.match(page, /loadEditorDays\(supabase, source\.id/);
  assert.match(page, /asEditorDays\(sourceDays\)/);
  assert.match(page, /libraryTitle\(source\.title, source\.month_start_date\)/);
  assert.match(page, /initial=\{\{ title, monthStartDate: "", notes: "", days \}\}/);
  assert.match(page, /mode="catalog"\s+clientId=\{null\}/);
  assert.doesNotMatch(page, /source\.notes|notes:\s*source/);
  // ?days= as on the client page; clients only, never staff or managers.
  assert.match(page, /daysFromPicks\(mode\.tokens, savedDays\)/);
  assert.match(page, /loadCatalogClients\(supabase\)/);
  assert.doesNotMatch(page + chooser + picker, /["'`]manager["'`]|is_staff|role", "(admin|manager)"/);
  // The chooser's three paths only link to the editor.
  assert.match(chooser, /\?start=blank/);
  assert.match(chooser, /\?days=\$\{picksToParam\(picks\)\}/);
  assert.match(picker, /\/admin\/programs\/new\?from=\$\{p\.id\}/);
  // The catalogue list's New programme button keeps its link.
  assert.match(read("app/admin/programs/catalog-list.tsx"), /href="\/admin\/programs\/new"/);
});

test("the client list query in the shared loader is role client only", () => {
  const catalog = read("lib/catalog-programs.ts");
  const loader = catalog.slice(catalog.indexOf("export async function loadCatalogClients"));
  assert.match(loader, /\.eq\("role", "client"\)/);
});
