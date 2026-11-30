/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Round 1c, the admin client page (A1 to A4, A6): the This month / Next month
// slots, Later and Past, "Copy to <next month>", the next free month, the
// new-programme page's ?month= rule, and the moved header controls.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const acp = require("../src/lib/admin-client-programmes.ts");
const { t } = require("../src/lib/i18n.ts");

const SRC = path.join(__dirname, "../src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");
const CLIENT = "00000000-0000-4000-8000-000000000001";
const row = (id, month) => ({ id, month_start_date: month });
const NOV = new Date("2026-11-15T12:00:00Z");

test("slots, Later and Past follow today's bucket logic in the client's time zone", () => {
  const rows = [
    row("aug", "2026-08-01"), row("nov", "2026-11-01"), row("feb", "2027-02-01"),
    row("oct", "2026-10-01"), row("jan", "2027-01-01"), row("dec", "2026-12-01"),
    row("bad", "2026-11-02"),
  ];
  const layout = acp.layoutClientProgrammes(rows, NOV, "Europe/Istanbul");
  assert.equal(layout.thisMonth, "2026-11-01");
  assert.equal(layout.nextMonth, "2026-12-01");
  assert.equal(layout.current.id, "nov");
  assert.equal(layout.next.id, "dec");
  assert.deepEqual(layout.later.map((r) => r.id), ["jan", "feb"], "Later: soonest first");
  assert.deepEqual(layout.past.map((r) => r.id), ["oct", "aug"], "Past: newest first");
  assert.equal([layout.current, layout.next, ...layout.later, ...layout.past].some((r) => r.id === "bad"), false);

  // 1 Dec 01:00 UTC is still November in Toronto, already December in Istanbul.
  const edge = new Date("2026-12-01T01:00:00Z");
  assert.equal(acp.layoutClientProgrammes(rows, edge, "America/Toronto").current.id, "nov");
  const ist = acp.layoutClientProgrammes(rows, edge, "Europe/Istanbul");
  assert.equal(ist.current.id, "dec");
  assert.equal(ist.next.id, "jan");
  assert.deepEqual(ist.past.map((r) => r.id), ["nov", "oct", "aug"]);

  // Empty slots and the year boundary.
  const empty = acp.layoutClientProgrammes([], new Date("2026-12-20T12:00:00Z"), "UTC");
  assert.deepEqual([empty.thisMonth, empty.nextMonth, empty.current, empty.next], ["2026-12-01", "2027-01-01", null, null]);
});

test("a second programme in one month (impossible with the unique index) is listed, never hidden", () => {
  const layout = acp.layoutClientProgrammes([row("a", "2026-11-01"), row("b", "2026-11-01")], NOV, "UTC");
  assert.equal(layout.current.id, "a");
  assert.deepEqual(layout.later.map((r) => r.id), ["b"]);
});

test("Continue from: the latest earlier programme by month", () => {
  const rows = [row("aug", "2026-08-01"), row("oct", "2026-10-01"), row("jan", "2027-01-01")];
  assert.equal(acp.latestBefore(rows, "2026-11-01").id, "oct");
  assert.equal(acp.latestBefore(rows, "2026-12-01").id, "oct");
  assert.equal(acp.latestBefore(rows, "2026-10-01").id, "aug", "strictly before");
  assert.equal(acp.latestBefore(rows, "2026-08-01"), null, "no earlier programme: just New programme");
  assert.equal(acp.latestBefore([row("nov", "2026-11-01")], "2026-12-01").id, "nov");
});

test("the next free month skips taken months and rolls across years", () => {
  assert.equal(acp.nextFreeMonth(["2026-12-01"], "2026-12-01"), "2027-01-01");
  assert.equal(acp.nextFreeMonth(["2026-12-01", "2027-01-01", "2027-02-01"], "2026-12-01"), "2027-03-01");
  assert.equal(acp.nextFreeMonth(new Set(["2027-01-01"]), "2026-11-01"), "2026-12-01");
});

test("Copy to <next month>: a link when free, the taken panel's two links otherwise, nothing on next month's card", () => {
  const free = [row("oct", "2026-10-01"), row("nov", "2026-11-01")];
  const freeLayout = acp.layoutClientProgrammes(free, NOV, "UTC");
  const used = free.map((r) => r.month_start_date);
  const toDec = acp.copyToNextMonth(free[1], freeLayout, used, CLIENT);
  assert.deepEqual(toDec, {
    kind: "free",
    month: "2026-12-01",
    href: `/admin/clients/${CLIENT}/programs/new?copyFrom=nov&month=2026-12-01`,
  });
  assert.equal(acp.copyToNextMonth(free[0], freeLayout, used, CLIENT).href, `/admin/clients/${CLIENT}/programs/new?copyFrom=oct&month=2026-12-01`, "a Past row copies to next month too");

  const taken = [...free, row("dec", "2026-12-01"), row("jan", "2027-01-01")];
  const takenLayout = acp.layoutClientProgrammes(taken, NOV, "UTC");
  const takenUsed = taken.map((r) => r.month_start_date);
  const panel = acp.copyToNextMonth(taken[1], takenLayout, takenUsed, CLIENT);
  assert.equal(panel.kind, "taken");
  assert.equal(panel.month, "2026-12-01");
  assert.equal(panel.openHref, `/admin/clients/${CLIENT}/programs/dec/edit`, "Open December: its editor");
  assert.equal(panel.freeMonth, "2027-02-01", "the first month after next without a programme");
  assert.equal(panel.freeHref, `/admin/clients/${CLIENT}/programs/new?copyFrom=nov&month=2027-02-01`);
  assert.equal(takenUsed.includes(panel.freeMonth), false, "never overwrites");
  assert.equal(acp.copyToNextMonth(taken[2], takenLayout, takenUsed, CLIENT), null, "not on next month's own card");
  assert.equal(acp.copyToNextMonth(taken[3], takenLayout, takenUsed, CLIENT).kind, "taken", "a Later row too");
});

test("?month= on the new-programme page: first of a month, not before the current month, not taken", () => {
  const used = ["2026-12-01"];
  assert.equal(acp.requestedNewMonth("2027-01-01", used, NOV, "UTC"), "2027-01-01");
  assert.equal(acp.requestedNewMonth("2026-11-01", used, NOV, "UTC"), "2026-11-01", "the current month is fine");
  assert.equal(acp.requestedNewMonth(["2027-03-01", "2027-04-01"], used, NOV, "UTC"), "2027-03-01", "the first value wins");
  for (const bad of ["2026-12-01", "2026-10-01", "2027-01-02", "2027-13-01", "", "junk", undefined, null, 20270101]) {
    assert.equal(acp.requestedNewMonth(bad, used, NOV, "UTC"), null, `rejects ${bad}`);
  }
  // 1 Dec 01:00 UTC: November is still current in Toronto, already past in Istanbul.
  const edge = new Date("2026-12-01T01:00:00Z");
  assert.equal(acp.requestedNewMonth("2026-11-01", [], edge, "America/Toronto"), "2026-11-01");
  assert.equal(acp.requestedNewMonth("2026-11-01", [], edge, "Europe/Istanbul"), null);
});

test("the review state: the latest review per programme, as a date in the client's zone", () => {
  const dates = acp.reviewDates([
    { program_id: "oct", created_at: "2026-10-31T22:30:00+00:00" },
    { program_id: "oct", created_at: "2026-10-28T10:00:00+00:00" },
    { program_id: "sep", created_at: "not a date" },
  ], "Europe/Istanbul");
  assert.equal(dates.get("oct"), "2026-11-01", "22:30 UTC is already 1 November in Istanbul");
  assert.equal(dates.has("sep"), false);
  assert.equal(acp.reviewDates([{ program_id: "oct", created_at: "2026-10-31T22:30:00Z" }], "UTC").get("oct"), "2026-10-31");
});

test("labels: the month alone, first names, links, and both languages", () => {
  assert.equal(acp.monthName("2026-12-01", "en"), "December");
  assert.equal(acp.monthName("2026-12-01", "tr"), "Aralık");
  assert.equal(acp.firstNameOr("  Deniz   Aydın ", "x"), "Deniz");
  assert.equal(acp.firstNameOr("", "deniz@example.com"), "deniz@example.com");
  assert.equal(acp.newProgrammeHref(CLIENT), `/admin/clients/${CLIENT}/programs/new`);
  assert.equal(acp.newProgrammeHref(CLIENT, { month: "2026-12-01" }), `/admin/clients/${CLIENT}/programs/new?month=2026-12-01`);
  assert.equal(acp.libraryCopyHref("p1"), "/admin/programs/new?from=p1");
  assert.equal(acp.viewAsClientHref(CLIENT, "p1"), `/admin/clients/${CLIENT}/view/p1`);
  assert.equal(acp.PAST_VISIBLE, 6);
  for (const lang of ["en", "tr"]) {
    for (const key of ["acp.copyTo", "acp.takenTitle", "acp.takenBody", "acp.open", "acp.saveToLibrary", "acp.saveToLibraryHint", "acp.reviewSent", "acp.noReview", "acp.showAll", "acp.nutritionOpen", "acp.nutritionShow", "acp.editDetails", "acp.changeRole", "acp.deleteClient", "acp.heightHint", "acp.nextMonth", "acp.later", "acp.nothingPlanned", "acp.otherWays"]) {
      assert.notEqual(t(lang, key), key, `${lang} ${key}`);
      assert.doesNotMatch(t(lang, key), /—/, `no em dash in ${key}`);
    }
  }
  assert.equal(t("en", "acp.takenBody", { name: "Deniz", month: "December", source: "November" }),
    "Deniz gets one programme a month. Open December’s to change it, or copy November into the next free month.");
  assert.equal(t("en", "acp.heightHint"), "Used to calculate the client's BMI.");
  assert.equal(t("tr", "acp.heightHint"), "Danışanın vücut kitle indeksini (VKİ) hesaplamak için kullanılır.");
});

test("the page wiring: one nutrition control, the ⋯ menu, slots, Past and Later", () => {
  const page = read("app/admin/clients/[id]/page.tsx");
  assert.match(page, /layoutClientProgrammes\(rows, new Date\(\), client\.timezone\)/);
  assert.match(page, /limit=\{PAST_VISIBLE\}/);
  assert.match(page, /lg:grid-cols-2/, "two columns on iPad landscape, one on phones");
  assert.doesNotMatch(page, /nutri\.managePlan|ResetPasswordButton|SendNotificationButton|ManageClientButton/);
  // Header order: View as client, Nutrition, + New programme, ⋯.
  const order = ["admin.viewData", "<NutritionToggle", "np.title", "<ClientActionsMenu"].map((s) => page.indexOf(s));
  assert.ok(order.every((i, n) => i > 0 && (n === 0 || i > order[n - 1])), `header order ${order}`);
  assert.doesNotMatch(page, /role\.\$\{client\.role\}/, "the hidden manager role never shows as a badge");

  const nutrition = read("app/admin/clients/[id]/nutrition-toggle.tsx");
  assert.match(nutrition, /setNutritionEnabled\(clientId, !enabled\)/);
  assert.match(nutrition, /role="switch"/);
  assert.match(nutrition, /\/nutrition`/);

  const menu = read("app/admin/clients/[id]/client-actions-menu.tsx");
  assert.match(menu, /const canChangeRole = isAdmin && !isSelf;/);
  assert.match(menu, /const canDelete = isAdmin && !isSelf && role === "client";/);
  assert.match(menu, /popDangerItemClass/);

  const manage = read("app/admin/clients/[id]/manage-client-button.tsx");
  const start = manage.indexOf("export function ManageModal");
  const details = manage.slice(start, manage.indexOf("/**", start));
  assert.doesNotMatch(details, /RoleSelect|assignRole|deleteClient/, "Edit details: name, email, language and height only");
  assert.match(details, /acp\.heightHint/);
  assert.doesNotMatch(details, /profile\.heightHint/);
  assert.match(manage, /assignRole\(\{ userId, role \}\)/);

  const popover = read("app/admin/clients/[id]/popover.tsx");
  assert.match(popover, /e\.key === "Escape"/);
  assert.match(popover, /pointerdown/);
  assert.match(popover, /aria-expanded=\{open\}/);
});

test("the new-programme page honours ?month= on every entry", () => {
  const page = read("app/admin/clients/[id]/programs/new/page.tsx");
  assert.equal((page.match(/requestedNewMonth\(query\.month/g) ?? []).length, 2, "chooser and editor");
  assert.match(page, /month = requested \?\? nextMonthISO\(source\.month_start_date\)/);
  const chooser = read("app/admin/clients/[id]/programs/new/new-programme-chooser.tsx");
  assert.match(chooser, /copyFrom=\$\{latest\.id\}\$\{forMonth\}/);
});

test("the membership tier colours are gone (unused since membership left the UI)", () => {
  assert.doesNotMatch(read("app/globals.css"), /--mem-/);
});
