/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Usernames and the addresses made of them. tests/fixtures/usernames.json is
// also run against migration 0024 itself in an in-memory Postgres.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const list = require("./fixtures/usernames.json");
const U = require("../src/lib/username.ts");
const A = require("../src/lib/client-address.ts");
const { safeNextPath, loginPath } = require("../src/lib/next-path.ts");

const ROOT = path.join(__dirname, "..");
const SQL = fs.readFileSync(path.join(ROOT, "supabase/migrations/0024_client_usernames.sql"), "utf8").replace(/\r\n/g, "\n");

test("names become usernames: Turkish letters first, then other accents (the list shared with the SQL)", () => {
  for (const [name, slug] of list.slugs) assert.equal(U.usernameFromName(name), slug, name);
  assert.equal(U.usernameFromName(null), "");
  const taken = new Set();
  for (const [name, username] of list.sequence) {
    const got = U.freeUsername(name, (u) => taken.has(u));
    assert.equal(got, username, name);
    assert.ok(U.isUsername(got), got);
    taken.add(got);
  }
});

test("what is a username", () => {
  for (const ok of ["berka-kadioglu", "madonna-1", "a-b", "j-r-r-tolkien", "x".repeat(29) + "-" + "y".repeat(30)]) assert.ok(U.isUsername(ok), ok);
  for (const bad of ["", "berka", "Berka-K", "berka--k", "-berka-k", "berka-k-", "berka_k", "berka-kadıoğlu", "a-" + "b".repeat(60), "membership-inactive", null, 5]) assert.equal(U.isUsername(bad), false, String(bad));
});

test("the SQL has the same format, length and reserved names", () => {
  const block = SQL.slice(SQL.indexOf("function public.username_is_reserved"), SQL.indexOf("alter table public.profiles add column"));
  const names = [...block.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]);
  assert.deepEqual(names, [...U.RESERVED_USERNAMES]);
  assert.ok(SQL.includes("username ~ '^[a-z0-9]+(-[a-z0-9]+)+$' and char_length(username) between 3 and 60"));
});

test("no address of the site can be somebody's username, today or after the next new page", () => {
  const top = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory() && /^\(.*\)$/.test(entry.name)) walk(path.join(dir, entry.name));
      // Folders are routes; of the files only Next's metadata files are.
      else if (entry.isDirectory()) top.push(entry.name);
      else if (/^(favicon|icon|apple-icon|opengraph-image|twitter-image|manifest|robots|sitemap)\d*\./.test(entry.name)) top.push(entry.name.split(".")[0], entry.name);
    }
  };
  walk(path.join(ROOT, "src/app"));
  for (const entry of fs.readdirSync(path.join(ROOT, "public"))) top.push(entry);
  assert.ok(top.includes("dashboard") && top.includes("assessment"), "the walk reads route groups too");
  for (const name of top) assert.equal(U.isUsername(name.toLowerCase()), false, `add "${name}" to RESERVED_USERNAMES (and a migration)`);
});

test("redirected addresses are reserved too", async () => {
  const { LEGACY_MEMBERSHIP_INACTIVE_PATH } = require("../src/lib/route-access.ts");
  const { PUBLIC_PATHS } = require("../src/lib/constants.ts");
  const sources = (await require("../next.config.ts").default.redirects()).map((r) => r.source);
  for (const p of [...sources, ...PUBLIC_PATHS, LEGACY_MEMBERSHIP_INACTIVE_PATH]) assert.equal(U.isUsername(p.split("/")[1]), false, p);
});

test("months in addresses: both languages, always", () => {
  assert.equal(A.monthSlug("2026-12-01", "en"), "december-2026");
  assert.equal(A.monthSlug("2026-12-01", "tr"), "aralik-2026");
  for (let m = 1; m <= 12; m++) {
    const monthStart = `2027-${String(m).padStart(2, "0")}-01`;
    for (const lang of ["en", "tr"]) assert.deepEqual(A.parseMonthSlug(A.monthSlug(monthStart, lang)), { monthStart, lang });
  }
  assert.deepEqual(A.parseMonthSlug("Aralık-2026"), { monthStart: "2026-12-01", lang: "tr" });
  assert.deepEqual(A.parseMonthSlug("ŞUBAT-2027"), { monthStart: "2027-02-01", lang: "tr" });
  for (const bad of ["", "december", "2026-12", "december-26", "december-1999", "december-2026-x", "dezember-2026", "constructor-2026"]) assert.equal(A.parseMonthSlug(bad), null, bad);
});

test("client addresses: what the proxy lets through and what stays a 404", () => {
  const { parseClientAddress, isClientAddressPath } = A;
  assert.deepEqual(parseClientAddress(["Berka-Kadioglu", "December-2026"]), { username: "berka-kadioglu", month: { monthStart: "2026-12-01", lang: "en" } });
  assert.deepEqual(parseClientAddress(["berka-kadioglu"]), { username: "berka-kadioglu", month: null });
  for (const ok of ["/berka-kadioglu", "/berka-kadioglu/aralik-2026", "/berka-kadioglu/aral%C4%B1k-2026"]) assert.ok(isClientAddressPath(ok), ok);
  for (const bad of ["/", "/berka", "/dashboard", "/admin/clients", "/membership-inactive", "/berka-kadioglu/", "/berka-kadioglu/pdf", "/berka-kadioglu/december-2026/x", "/%E0%A4%A/december-2026", "//berka-kadioglu", "berka-kadioglu"])
    assert.equal(isClientAddressPath(bad), false, bad);
});

test("the address as it is sent: short origin, month in the client's language; local while developing", () => {
  const { clientAddressUrl } = A;
  assert.equal(clientAddressUrl("berka-kadioglu", "2026-12-01", "en"), "https://trainwithalisan.com/berka-kadioglu/december-2026");
  assert.equal(clientAddressUrl("berka-kadioglu", "2026-12-01", "tr"), "https://trainwithalisan.com/berka-kadioglu/aralik-2026");
  assert.equal(clientAddressUrl("berka-kadioglu", null, "tr"), "https://trainwithalisan.com/berka-kadioglu");
  assert.equal(clientAddressUrl("berka-kadioglu", null, "en", "http://localhost:3000"), "http://localhost:3000/berka-kadioglu");
});

test("next: only a plain path of this site survives", () => {
  for (const [value, want] of [
    ["/dashboard/123?day=2", "/dashboard/123?day=2"],
    ["/berka-kadioglu/december-2026", "/berka-kadioglu/december-2026"],
    ["/a/../admin", "/admin"],
    ["/x#y", "/x"],
  ]) assert.equal(safeNextPath(value), want, value);
  for (const bad of [
    "https://evil.example", "//evil.example", "///evil.example", "/\\evil.example", "\\\\evil.example", "/\t/evil.example", "/\n/evil.example", " /dashboard",
    "javascript:alert(1)", "dashboard", "", "/login", "/login?next=/x", "/.//evil.example", "/a/..//evil.example", "/x\u0000", "/" + "a".repeat(600), null, undefined, 5, ["/dashboard"],
  ]) assert.equal(safeNextPath(bad), null, String(bad));
  assert.equal(loginPath("/dashboard"), "/login");
  assert.equal(loginPath("/admin"), "/login");
  assert.equal(loginPath("/dashboard/abc", "?day=2"), "/login?next=%2Fdashboard%2Fabc%3Fday%3D2");
  for (const bad of ["//evil.example", "/no-such/page", "/berka", "/dashboard/..//evil.example", "/admin/../x"]) assert.equal(loginPath(bad), "/login", bad);
});

test("ready passwords: two different plain words and three digits, from at least 250 words", () => {
  const { PASSWORD_WORDS, readyPassword } = require("../src/lib/ready-password.ts");
  assert.ok(PASSWORD_WORDS.length >= 250);
  assert.equal(new Set(PASSWORD_WORDS).size, PASSWORD_WORDS.length);
  for (const word of PASSWORD_WORDS) assert.match(word, /^[a-z]{4,10}$/);
  const seen = new Set();
  for (let i = 0; i < 500; i++) {
    const [a, b, n, ...rest] = readyPassword().split("-");
    assert.equal(rest.length, 0);
    assert.ok(PASSWORD_WORDS.includes(a) && PASSWORD_WORDS.includes(b) && a !== b);
    assert.match(n, /^[1-9]\d\d$/);
    seen.add(`${a}-${b}-${n}`);
  }
  assert.ok(seen.size > 495);
  // The list stays on the server.
  const src = path.join(ROOT, "src");
  for (const file of fs.readdirSync(src, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f))) {
    const code = fs.readFileSync(path.join(src, file), "utf8");
    if (/^["']use client["']/m.test(code)) assert.doesNotMatch(code, /lib\/ready-password/, file);
  }
});
