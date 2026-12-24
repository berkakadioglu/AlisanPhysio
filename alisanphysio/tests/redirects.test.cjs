/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Addresses that went away still lead somewhere: they are on a CV, in old
// messages and in bookmarks.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pathToRegexp } = require("next/dist/compiled/path-to-regexp");
const config = require("../next.config.ts").default;

/** Where next.config.ts sends an address, as Next matches it (the first rule wins). */
async function sentTo(pathname) {
  for (const rule of await config.redirects()) {
    if (pathToRegexp(rule.source, [], { strict: true, sensitive: false }).test(pathname)) return rule;
  }
  return null;
}

test("/demo and everything under it lead to the home page, never to a 404", async () => {
  for (const pathname of ["/demo", "/Demo", "/demo/progress", "/demo/a/b/c"]) {
    const rule = await sentTo(pathname);
    assert.equal(rule?.destination, "/", pathname);
    assert.equal(rule.permanent, false, pathname);
  }
  // Only that word: a client's address or another page is left alone.
  for (const pathname of ["/", "/demo-client", "/demos", "/fms", "/login"]) assert.equal(await sentTo(pathname), null, pathname);
});

test("the other addresses that went away", async () => {
  assert.equal((await sentTo("/pricing")).destination, "/#plans");
  assert.equal((await sentTo("/dashboard/profile")).destination, "/dashboard");
  assert.equal((await sentTo("/dashboard/past/2026-10")).destination, "/dashboard");
  assert.equal((await sentTo("/admin/availability")).destination, "/admin");
});
