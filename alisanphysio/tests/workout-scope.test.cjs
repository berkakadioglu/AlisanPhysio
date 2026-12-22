/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The private link page's workout storage scope (src/lib/workout-scope.ts):
// the first 16 hex characters of SHA-256(token), so the token itself never
// lands in the browser's localStorage.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const { workoutScopeForToken } = require("../src/lib/workout-scope.ts");
const { workoutStorageKey, workoutLogKey } = require("../src/lib/workout.ts");

const TOKENS = ["k3Jx9_QvZ2mW8pLr4tYb6nHc1sDf0aGe", "AbCdEfGhIjKlMnOpQrStUvWxYz012345", "0123456789abcdef0123456789abcdef"];

test("the scope is 16 lowercase hex characters: the start of SHA-256(token)", () => {
  for (const token of TOKENS) {
    const scope = workoutScopeForToken(token);
    assert.match(scope, /^[0-9a-f]{16}$/);
    assert.equal(scope, crypto.createHash("sha256").update(token).digest("hex").slice(0, 16));
  }
});

test("the scope is deterministic and different per token", () => {
  for (const token of TOKENS) assert.equal(workoutScopeForToken(token), workoutScopeForToken(token));
  const scopes = new Set(TOKENS.map(workoutScopeForToken));
  assert.equal(scopes.size, TOKENS.length);
  assert.notEqual(workoutScopeForToken("a"), workoutScopeForToken("b"));
});

test("neither the scope nor the storage keys (session and log) contain the token", () => {
  for (const token of TOKENS) {
    const scope = workoutScopeForToken(token);
    assert.equal(scope.includes(token), false);
    assert.equal(token.includes(scope), false);
    const key = workoutStorageKey(scope, 2);
    assert.equal(key, `twa-workout:v3:${scope}:2`);
    assert.equal(key.includes(token), false);
    const logKey = workoutLogKey(scope);
    assert.equal(logKey, `twa-workout-log:v1:${scope}`);
    assert.equal(logKey.includes(token), false);
  }
});

test("the link page passes the hashed scope (never the token) to the programme view", () => {
  const page = fs.readFileSync(path.join(__dirname, "../src/app/p/[token]/page.tsx"), "utf8");
  assert.match(page, /import \{ workoutScopeForToken \} from "@\/lib\/workout-scope"/);
  assert.match(page, /workoutScope=\{workoutScopeForToken\(token\)\}/);
  assert.doesNotMatch(page, /workoutScope=\{token\}/);
  const helper = fs.readFileSync(path.join(__dirname, "../src/lib/workout-scope.ts"), "utf8");
  assert.match(helper, /from "node:crypto"/, "the helper stays server-side (node:crypto)");
  assert.doesNotMatch(helper, /["']use client["']/);
});
