/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Alişan's shelf: which month opens, who stands on it, what a cover says, and "Write" for the month shown.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const shelf = require("../src/lib/shelf.ts");

const TODAY = "2026-12-22";
const person = (id, over = {}) => ({ id, name: `Name ${id}`, role: "client", createdOn: "2026-01-10", ...over });
const program = (clientId, monthStart, over = {}) => ({ id: `${clientId}-${monthStart}`, clientId, monthStart, days: 3, ...over });
const build = (over) =>
  shelf.buildShelf({ people: [], programs: [], pictures: new Map(), month: "2027-01-01", today: TODAY, ...over });
const ids = (covers) => covers.map((c) => c.id);

test("the pills: two months back, this one, the next one; an address outside them opens the usual month", () => {
  assert.deepEqual(shelf.shelfMonths("2026-12-22"), ["2026-10-01", "2026-11-01", "2026-12-01", "2027-01-01"]);
  assert.equal(shelf.monthParam("2027-01"), "2027-01-01");
  assert.equal(shelf.monthParam("2027-01-01"), "2027-01-01");
  for (const bad of [undefined, "", "2027", "2027-13", "2027-1", "January", ["2027-01"], "2027-01-15"]) assert.equal(shelf.monthParam(bad), null, String(bad));
  assert.equal(shelf.monthValue("2027-01-01"), "2027-01");
});

test("next month opens from the 20th on, as long as somebody still needs it", () => {
  const people = [person("a"), person("b")];
  const some = [program("a", "2026-12-01"), program("b", "2026-12-01"), program("a", "2027-01-01")];
  const all = [...some, program("b", "2027-01-01")];
  const opens = (today, programs, asked = null) => shelf.openMonth({ people, programs, today, asked });
  assert.equal(opens("2026-12-19", some), "2026-12-01");
  assert.equal(opens("2026-12-20", some), "2027-01-01");
  assert.equal(opens("2026-12-31", all), "2026-12-01", "everybody has January");
  assert.equal(opens("2026-12-31", all, "2027-01-01"), "2027-01-01", "the choice in the address wins");
  assert.equal(opens("2026-12-31", all, "2026-10-01"), "2026-10-01");
  assert.equal(opens("2026-12-31", all, "2026-05-01"), "2026-12-01", "not one of the pills");
});

test("on the shelf: a program in the two months before, new in the last 45 days, or one for the month shown", () => {
  const people = [
    person("dec"), person("nov"), person("oct"), person("jan"),
    person("new", { createdOn: "2026-11-07" }), person("old", { createdOn: "2026-11-06" }),
    person("coach", { role: "admin" }),
  ];
  const programs = [
    program("dec", "2026-12-01"), program("nov", "2026-11-01"), program("oct", "2026-10-01"), program("jan", "2027-01-01"), program("coach", "2026-12-01"),
  ];
  const s = build({ people, programs });
  assert.deepEqual(ids(s.todo).sort(), ["dec", "new", "nov"]);
  assert.deepEqual(ids(s.ready), ["jan"]);
  assert.deepEqual([...s.others].sort(), ["coach", "oct", "old"]);
  // Nobody is lost, whatever the month.
  for (const month of shelf.shelfMonths(TODAY)) {
    const x = build({ people, programs, month });
    assert.equal(new Set([...ids(x.todo), ...ids(x.ready), ...x.others]).size, people.length, month);
  }
});

test("a past month: who had a program, and who was there without one", () => {
  const people = [person("a"), person("b"), person("later", { createdOn: "2026-12-05" }), person("then", { createdOn: "2026-11-20" })];
  const programs = [program("a", "2026-11-01"), program("b", "2026-10-01"), program("b", "2026-12-01"), program("later", "2026-12-01")];
  const s = build({ people, programs, month: "2026-11-01" });
  assert.equal(s.past, true);
  assert.deepEqual(ids(s.ready), ["a"]);
  assert.deepEqual(ids(s.todo).sort(), ["b", "then"], "'later' was not a client in November");
  assert.deepEqual(s.others, ["later"]);
});

test("the covers stand in the alphabet of the reader", () => {
  const people = [person("c", { name: "Çağla" }), person("d", { name: "Deniz" }), person("z", { name: "Zeynep" }), person("n", { name: "Ada", createdOn: "2026-12-10" })];
  const programs = [program("c", "2026-12-01"), program("d", "2026-12-01"), program("z", "2026-12-01")];
  assert.deepEqual(ids(build({ people, programs, lang: "tr" }).todo), ["n", "c", "d", "z"]);
});

test("what a cover says", () => {
  const people = [person("a", { name: "Ada" }), person("b", { name: "Berk" }), person("n", { name: "Nil", createdOn: "2026-12-10" }), person("o", { name: "Omar" })];
  const programs = [program("a", "2026-12-01", { days: 1 }), program("b", "2027-01-01", { days: 4 }), program("o", "2026-11-01")];
  const s = build({ people, programs, pictures: new Map([["a", "AAAAAAAAAAA"]]) });
  const by = Object.fromEntries([...s.todo, ...s.ready].map((c) => [c.id, c]));
  assert.equal(by.a.picture, "AAAAAAAAAAA");
  assert.equal(by.n.picture, null);
  const say = (c, hero = false, lang = "en", month = "2027-01-01") => shelf.coverText(lang, c, { month, hero, past: false });
  assert.equal(say(by.a), "1 day in Dec");
  assert.equal(say(by.a, true), "Had 1 day in December");
  assert.equal(say(by.b), "4 days");
  assert.equal(say(by.n), "New");
  assert.equal(say(by.o), "3 days in Nov");
  assert.equal(say(by.a, true, "tr"), "Aralık ayında 1 günü vardı");
  assert.equal(shelf.coverText("en", { ...by.a, days: null }, { month: "2026-11-01", hero: false, past: true }), "No program");
});

test("the line under the month", () => {
  const line = (over) => shelf.shelfLine("en", { month: "2027-01-01", past: false, todo: [], ready: [], ...over });
  assert.equal(line({ todo: [1, 2], ready: [1] }), "2 to write");
  assert.equal(line({ ready: [1] }), "Everyone has January.");
  assert.equal(line({}), "", "nobody at all");
  assert.equal(line({ past: true, todo: [1], ready: [1, 2] }), "2 had a program");
  assert.equal(line({ past: true, ready: [1, 2] }), "Everyone had a program");
  assert.equal(line({ past: true, todo: [1] }), "Nobody had a program");
});

test("quiet: trained once, has a program this month, and nothing for 14 days", () => {
  const people = [person("a"), person("b"), person("c"), person("d"), person("coach", { role: "admin" })];
  const programs = ["a", "b", "c", "coach"].map((id) => program(id, "2026-12-01"));
  const last = new Map([["a", "2026-12-06"], ["b", "2026-12-09"], ["d", "2026-10-01"], ["coach", "2026-01-01"]]);
  assert.deepEqual(shelf.quietClients({ people, programs, last, today: TODAY }), [{ id: "a", name: "Name a", days: 16 }]);
  assert.equal(shelf.quietClients({ people, programs, last: new Map([["b", "2026-12-08"]]), today: TODAY })[0].days, 14);
});

test("the month of a new program: the one asked for, in every way of writing it", () => {
  const now = new Date("2026-12-22T09:00:00Z");
  const pick = (over) => shelf.newProgramMonth({ asked: null, used: ["2026-12-01"], copyOf: null, now, timeZone: "Europe/Istanbul", ...over });
  // As before: the first free month, a copy is for the month after its source.
  assert.equal(pick({}), "2027-01-01");
  assert.equal(pick({ copyOf: "2026-12-01" }), "2027-01-01");
  assert.equal(pick({ copyOf: "2026-10-01" }), "2026-11-01");
  // Asked for.
  assert.equal(pick({ asked: "2027-02-01" }), "2027-02-01");
  assert.equal(pick({ asked: "2027-02-01", copyOf: "2026-10-01" }), "2027-02-01");
  // That month is written already: nothing is overwritten, today's rules again.
  assert.equal(pick({ asked: "2026-12-01" }), "2027-01-01");
  assert.equal(pick({ asked: "2026-12-01", copyOf: "2026-12-01" }), "2027-01-01");
});

test("'Copy to ...' never aims at a month that is written or over", () => {
  const now = new Date("2026-12-22T09:00:00Z");
  const to = (source, used) => shelf.copyMonth(source, used, now, "Europe/Istanbul");
  assert.equal(to("2026-12-01", ["2026-12-01"]), "2027-01-01");
  assert.equal(to("2026-10-01", ["2026-10-01", "2026-12-01"]), "2027-01-01");
  assert.equal(to("2026-10-01", ["2026-10-01"]), "2026-12-01");
  assert.equal(to("2027-01-01", ["2026-12-01", "2027-01-01"]), "2027-02-01");
});

test("links to a new program carry the month", () => {
  assert.equal(shelf.newProgramHref("c1", "2027-01-01"), "/admin/clients/c1/programs/new?month=2027-01");
  assert.equal(shelf.newProgramHref("c1", null), "/admin/clients/c1/programs/new");
  assert.equal(shelf.newProgramHref("c1", "2027-01-01", { copyFrom: "p1" }), "/admin/clients/c1/programs/new?copyFrom=p1&month=2027-01");
  assert.equal(shelf.newProgramHref("c1", null, { days: "a,blank" }), "/admin/clients/c1/programs/new?days=a,blank");
});

test("landing: who was to write last time and is ready now, only for the same month", () => {
  const seen = (over) => JSON.stringify({ month: "2027-01-01", width: 1180, covers: { a: [0, 0, 400, 300], b: [420, 0, 200, 150] }, ...over });
  const parse = shelf.parseSeen;
  assert.deepEqual(shelf.landedIds(parse(seen()), "2027-01-01", ["b", "c"]), ["b"]);
  assert.deepEqual(shelf.landedIds(parse(seen()), "2026-12-01", ["b"]), []);
  for (const bad of [null, "", "{", "[]", '{"month":1}', seen({ covers: { a: [1, 2] } }), seen({ covers: { a: "x" } })]) {
    assert.deepEqual(shelf.landedIds(parse(bad), "2027-01-01", ["a"]), [], String(bad));
  }
});
