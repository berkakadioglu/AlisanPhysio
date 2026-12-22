/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { DASHBOARD_BASE, activeTabFor, clientViewBase } = require("../src/lib/client-view.ts");

const CLIENT = "4f1c2b3a-1111-4222-8333-444455556666";
const PROGRAM = "9a8b7c6d-aaaa-4bbb-8ccc-ddddeeeeffff";
const BASE = `/admin/clients/${CLIENT}/view`;
const SRC = path.join(__dirname, "../src");

test("activeTabFor resolves the client's pages and the staff view onto the same tabs", () => {
  assert.equal(DASHBOARD_BASE, "/dashboard");
  assert.equal(clientViewBase(CLIENT), BASE);

  for (const base of [DASHBOARD_BASE, BASE]) {
    assert.equal(activeTabFor(base, base), "program");
    assert.equal(activeTabFor(`${base}/${PROGRAM}`, base), "program", "every month is the program");
    assert.equal(activeTabFor(`${base}/progress`, base), "progress");
    assert.equal(activeTabFor(`${base}/nutrition`, base), "nutrition");
    assert.equal(activeTabFor(`${base}/review`, base), null);
    assert.equal(activeTabFor(`${base}/${PROGRAM}/more`, base), null);
  }

  // Paths outside the mirrored base, including look-alike prefixes, have no tab.
  assert.equal(activeTabFor(`/admin/clients/${CLIENT}`, BASE), null);
  assert.equal(activeTabFor(`/admin/clients/${CLIENT}/viewer`, BASE), null);
  assert.equal(activeTabFor("/dashboard/progress", BASE), null);
  assert.equal(activeTabFor("/dashboards"), null);
});

function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

const read = (file) => fs.readFileSync(file, "utf8");
const VIEW_FILES = filesUnder(path.join(SRC, "app/admin/clients/[id]/view")).filter((file) => /\.tsx?$/.test(file));
const CONTENT_FILES = ["app/dashboard/nutrition/nutrition-content.tsx", "lib/program-home-data.ts"].map((rel) => path.join(SRC, rel));

test("staff view routes are read-only: no dashboard links, actions, forms or client-only chrome", () => {
  assert.ok(VIEW_FILES.length >= 6, "expected the staff view route files");
  for (const file of [...VIEW_FILES, ...CONTENT_FILES]) {
    const src = read(file);
    const name = path.relative(SRC, file);
    assert.doesNotMatch(src, /href=\{?\s*["'`]\/dashboard/, `${name} links to /dashboard`);
    assert.doesNotMatch(src, /from\s+["'][^"']*actions["']/, `${name} imports an actions module`);
    assert.doesNotMatch(src, /["']use server["']/, `${name} declares server actions`);
    for (const forbidden of ["<form", "NotificationBell", "AccountMenu", "SaveTimeZone"]) {
      assert.equal(src.includes(forbidden), false, `${name} contains ${forbidden}`);
    }
  }
});

test("the client's pages load everything for the client in the address, never for the signed-in person", () => {
  const home = read(path.join(SRC, "app/admin/clients/[id]/view/client-view-home.tsx"));
  assert.match(home, /await requireStaff\(\)[\s\S]*loadProgramPage\(supabase, \{\s*clientId,[\s\S]*readOnly: true/);
  assert.match(home, /<ClientHome [^>]*\breadOnly \/>/);
  assert.match(read(path.join(SRC, "app/admin/clients/[id]/view/layout.tsx")), /await requireStaff\(\)[\s\S]*<ClientShell [^>]*\bpreview\b/);
  for (const page of ["app/dashboard/page.tsx", "app/dashboard/[programId]/page.tsx"]) {
    assert.match(read(path.join(SRC, page)), /clientId: user\.id,[\s\S]*readOnly: false/, page);
  }
});

test("the staff nutrition view checks the client's nutrition flag before loading the plan", () => {
  const src = read(path.join(SRC, "app/admin/clients/[id]/view/nutrition/page.tsx"));
  const gate = src.search(/if\s*\(\s*!\s*\(\s*await\s+nutritionEnabled\(/);
  const load = src.search(/await\s+loadNutritionPlan\(/);
  assert.ok(gate >= 0, "nutrition view has no nutritionEnabled gate");
  assert.ok(load >= 0, "nutrition view never loads the plan");
  assert.ok(gate < load, "nutritionEnabled must run before loadNutritionPlan");
  assert.match(src.slice(gate, load), /notFound\(\)/, "a disabled nutrition flag must 404 before the plan loads");
});
