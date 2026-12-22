/* eslint-disable @typescript-eslint/no-require-imports -- Runs with the existing dependency-free CommonJS test loader. */
// Hotfix: the client membership gate is open. Membership never redirects a
// signed-in client, the old /membership-inactive URL still lands somewhere,
// the admin gate is unchanged, and a client save never wipes stored
// membership values.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { routeRedirect } = require("../src/lib/route-access.ts");
const { PUBLIC_PATHS } = require("../src/lib/constants.ts");
const { membershipUpdateFields } = require("../src/lib/membership.ts");

const SRC = path.join(__dirname, "../src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8").replace(/\r\n/g, "\n");
const decide = (pathname, authenticated, role) =>
  routeRedirect({ pathname, authenticated, role, publicPaths: PUBLIC_PATHS });

/**
 * Load the real proxy session guard (src/lib/supabase/middleware.ts) against a
 * fake Supabase that returns `profileRow` for the signed-in user, and run one
 * request through it. Returns where it redirected (null = continued) and the
 * profile columns it asked for.
 */
async function runProxy(pathname, { user = { id: "user-1" }, profileRow = null } = {}) {
  const selects = [];
  const fakeSupabase = {
    auth: { getUser: async () => ({ data: { user } }) },
    from(table) {
      assert.equal(table, "profiles");
      return {
        select(cols) { selects.push(cols); return this; },
        eq() { return this; },
        async single() { return { data: profileRow, error: null }; },
      };
    },
  };
  const fakeNextServer = {
    NextResponse: {
      next: () => ({ kind: "next", cookies: { set() {}, getAll: () => [] } }),
      redirect: (url) => ({ kind: "redirect", pathname: url.pathname }),
    },
  };
  const original = Module._load;
  Module._load = function (request, parent, main) {
    if (request === "@supabase/ssr") return { createServerClient: () => fakeSupabase };
    if (request === "next/server") return fakeNextServer;
    return original.call(this, request, parent, main);
  };
  const file = require.resolve("../src/lib/supabase/middleware.ts");
  delete require.cache[file];
  let mod;
  try {
    mod = require(file);
  } finally {
    Module._load = original;
  }
  const request = {
    headers: new Headers(),
    cookies: { getAll: () => [], set() {} },
    nextUrl: { pathname, clone: () => ({ pathname }) },
  };
  const res = await mod.updateSession(request);
  return { redirect: res.kind === "redirect" ? res.pathname : null, selects };
}

test("open access: a client with null membership reaches /dashboard (live proxy guard)", async () => {
  const row = { role: "client", membership: null, membership_end_date: null };
  for (const p of ["/dashboard", "/dashboard/profile", "/dashboard/appointments"]) {
    const { redirect, selects } = await runProxy(p, { profileRow: row });
    assert.equal(redirect, null, `${p} must not redirect a client with no membership`);
    assert.deepEqual(selects, ["role"], "the proxy reads only role from profiles");
  }
});

test("open access: a client whose end date is in the past reaches /dashboard (live proxy guard)", async () => {
  const row = { role: "client", membership: "gold", membership_end_date: "2020-01-01" };
  const { redirect } = await runProxy("/dashboard", { profileRow: row });
  assert.equal(redirect, null);
  assert.equal((await runProxy("/login", { profileRow: row })).redirect, "/dashboard");
});

test("open access: /membership-inactive goes to /dashboard for a client and / for everyone else", async () => {
  assert.equal(decide("/membership-inactive", true, "client"), "/dashboard");
  assert.equal(decide("/membership-inactive", true, "admin"), "/");
  assert.equal(decide("/membership-inactive", true, "manager"), "/");
  assert.equal(decide("/membership-inactive", true, null), "/");
  assert.equal(decide("/membership-inactive", false, null), "/");

  assert.equal((await runProxy("/membership-inactive", { profileRow: { role: "client" } })).redirect, "/dashboard");
  assert.equal((await runProxy("/membership-inactive", { profileRow: { role: "admin" } })).redirect, "/");
  assert.equal((await runProxy("/membership-inactive", { user: null })).redirect, "/");

  assert.equal(PUBLIC_PATHS.includes("/membership-inactive"), false);
  assert.equal(
    fs.existsSync(path.join(SRC, "app/membership-inactive/page.tsx")),
    false,
    "the blocked page is deleted",
  );
});

test("open access: admin routes are unchanged", async () => {
  assert.equal(decide("/admin", false, null), "/login");
  assert.equal(decide("/admin/clients/x", false, null), "/login");
  assert.equal(decide("/admin", true, "client"), "/dashboard");
  assert.equal(decide("/admin/programs", true, "client"), "/dashboard");
  assert.equal(decide("/admin", true, null), "/dashboard");
  assert.equal(decide("/admin", true, "admin"), null);
  assert.equal(decide("/admin/clients/x", true, "manager"), null);
  assert.equal(decide("/login", true, "admin"), "/admin");
  assert.equal(decide("/login", true, "client"), "/dashboard");
  assert.equal(decide("/dashboard", false, null), "/login");
  // Public pages stay public for every signed-in state.
  for (const role of ["client", "admin", null]) {
    assert.equal(decide("/", true, role), null);
    assert.equal(decide("/p/abc", true, role), null);
  }

  assert.equal((await runProxy("/admin", { profileRow: { role: "client", membership: null } })).redirect, "/dashboard");
  assert.equal((await runProxy("/admin", { profileRow: { role: "admin" } })).redirect, null);
  assert.equal((await runProxy("/admin", { user: null })).redirect, "/login");
});

test("open access: no membership input or membership read is left in the gate", () => {
  const access = read("lib/route-access.ts");
  const guard = read("lib/supabase/middleware.ts");
  assert.doesNotMatch(access, /membershipIsActive/);
  assert.doesNotMatch(guard, /membershipActive|@\/lib\/membership|membership_end_date/);
  assert.match(guard, /\.select\("role"\)/);
});

test("updateClient: no membership keys in the profiles update when the input has none", async () => {
  const updates = [];
  const db = {
    from(table) {
      assert.equal(table, "profiles");
      return {
        update(payload) { updates.push(payload); return this; },
        async eq() { return { error: null }; },
      };
    },
  };
  const original = Module._load;
  Module._load = function (request, parent, main) {
    if (request === "@/lib/admin-auth") return { requireStaff: async () => ({ supabase: db }), requireAdmin: async () => ({ supabase: db }) };
    if (request === "@/lib/supabase/admin") return { createAdminClient: () => ({ auth: { admin: { updateUserById: async () => ({ error: null }) } } }) };
    if (request === "@/lib/i18n-server") return { getLang: async () => "en" };
    if (request === "next/cache") return { revalidatePath: () => {} };
    return original.call(this, request, parent, main);
  };
  const file = require.resolve("../src/app/admin/actions.ts");
  delete require.cache[file];
  let actions;
  try {
    actions = require(file);
  } finally {
    Module._load = original;
  }

  const base = { clientId: "c1", fullName: "Zz Test", email: "zz-test@example.com", language: "tr", height: "180" };
  assert.deepEqual(await actions.updateClient(base), { ok: true });
  assert.deepEqual(updates[0], { full_name: "Zz Test", language: "tr", height_cm: 180 });
  assert.equal("membership" in updates[0], false);
  assert.equal("membership_end_date" in updates[0], false);

  // Explicitly provided fields are still validated and written.
  await actions.updateClient({ ...base, membership: "gold", membershipEndDate: "2027-01-31" });
  assert.equal(updates[1].membership, "gold");
  assert.equal(updates[1].membership_end_date, "2027-01-31");
  const bad = await actions.updateClient({ ...base, membershipEndDate: "31/01/2027" });
  assert.equal(bad.ok, false);
  assert.equal(updates.length, 2, "an invalid end date writes nothing");
});

test("membershipUpdateFields: only provided fields, clearing the tier clears its end date", () => {
  assert.deepEqual(membershipUpdateFields({}), {});
  assert.deepEqual(membershipUpdateFields({ membershipEndDate: "" }), { membership_end_date: null });
  assert.deepEqual(membershipUpdateFields({ membership: "silver" }), { membership: "silver" });
  assert.deepEqual(membershipUpdateFields({ membership: "diamond" }), { membership: null, membership_end_date: null });
  assert.deepEqual(membershipUpdateFields({ membership: null, membershipEndDate: "2027-01-31" }), { membership: null, membership_end_date: null });
  assert.equal(membershipUpdateFields({ membershipEndDate: "2027-13-45x" }), null);
});

test("updateClient source: the update spreads membershipUpdateFields and names no membership column", () => {
  const src = read("app/admin/actions.ts");
  const start = src.indexOf("export async function updateClient(");
  assert.ok(start > 0);
  const body = src.slice(start, src.indexOf("\nexport ", start + 10));
  assert.match(body, /membershipUpdateFields\(input\)/);
  const update = body.slice(body.indexOf(".update({"), body.indexOf("})", body.indexOf(".update({")));
  assert.match(update, /\.\.\.membershipFields/);
  assert.doesNotMatch(update, /membership(_end_date)?\s*[:,]/, "no literal membership key in the update object");
  // The manage dialog no longer sends membership at all.
  const dialog = read("app/admin/clients/[id]/manage-client-button.tsx");
  assert.doesNotMatch(dialog, /membership/i);
});

test("membership is hidden from the UI", () => {
  for (const rel of [
    "app/admin/clients/[id]/manage-client-button.tsx",
    "app/admin/clients/[id]/page.tsx",
    "app/admin/clients/[id]/client-overview.tsx",
    "app/admin/page.tsx",
    "app/admin/shelf/shelf-view.tsx",
    "app/admin/new-client-modal.tsx",
    "app/dashboard/progress/measurements.tsx",
    "app/dashboard/layout.tsx",
    "components/client-home/client-home.tsx",
    "components/client-home/account-menu.tsx",
    "lib/program-home-data.ts",
  ]) {
    assert.doesNotMatch(read(rel), /membership/i, `${rel} still mentions membership`);
  }
  assert.equal(fs.existsSync(path.join(SRC, "components/membership-badge.tsx")), false);
  assert.equal(fs.existsSync(path.join(SRC, "app/admin/membership-select.tsx")), false);
  const i18n = read("lib/i18n.ts");
  assert.doesNotMatch(i18n, /"(inactive|membership|notif\.expiry)\./);
});

test("notifications: opening a page creates none (no height, membership or appointment reminders)", () => {
  assert.equal(fs.existsSync(path.join(SRC, "lib/notifications.ts")), false);
  for (const rel of ["app/dashboard/layout.tsx", "app/admin/admin-header.tsx", "lib/program-home-data.ts"]) {
    assert.doesNotMatch(read(rel), /\.(insert|upsert)\(|Reminders|generate\w*Notif/, rel);
  }
});
