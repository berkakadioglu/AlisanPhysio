/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Signing in: the same answer for a name nobody has, the limit on wrong
// passwords, and session cookies that only ever come from the server.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { trySignIn, SLOWEST_NO_MS } = require("../src/lib/sign-in.ts");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "src");
const files = fs.readdirSync(SRC, { recursive: true }).map(String).filter((f) => /\.(ts|tsx)$/.test(f));
const code = (file) => fs.readFileSync(path.join(SRC, file), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");

/** One client, deniz-celik / deniz@example.com, password "kettlebell-maple-427". */
function world({ limit = Infinity, counts = true, down = false } = {}) {
  let clock = 0;
  const log = { checked: [], slept: [], tries: new Map(), keys: [] };
  let nextId = 1;
  const parts = {
    emailFor: async (username) => ((clock += 40), username === "deniz-celik" ? "deniz@example.com" : null),
    beginTry: async (key) => {
      log.keys.push(key);
      if (!counts) return null;
      if (log.tries.size >= limit) return "wait";
      log.tries.set(nextId, key);
      return nextId++;
    },
    forgetTry: async (id) => void log.tries.delete(id),
    checkPassword: async (email, password) => {
      clock += 120;
      log.checked.push(email);
      if (down) return { failed: "down" };
      return email === "deniz@example.com" && password === "kettlebell-maple-427" ? { user: { id: "deniz" } } : { failed: "wrong" };
    },
    emailKey: (email) => `email:#${email.length}`,
    sleep: async (ms) => void ((clock += ms), log.slept.push(ms)),
    now: () => clock,
  };
  return { parts, log, time: () => clock };
}
const PASSWORD = "kettlebell-maple-427";

test("username, a typed name, or an email sign in; a right password is not counted", async () => {
  for (const identifier of ["deniz-celik", " Deniz-Celik ", "Deniz Çelik", "deniz@example.com", "DENIZ@example.com"]) {
    const { parts, log } = world();
    assert.deepEqual(await trySignIn({ identifier, password: PASSWORD }, parts), { ok: true, user: { id: "deniz" } }, identifier);
    assert.equal(log.tries.size, 0);
    assert.equal(log.slept.length, 0, "nobody waits for a right password");
  }
});

test("a space that came along with the password is forgiven, a different one is not", async () => {
  const { parts } = world();
  assert.equal((await trySignIn({ identifier: "deniz-celik", password: ` ${PASSWORD} ` }, parts)).ok, true);
  assert.equal((await trySignIn({ identifier: "deniz-celik", password: PASSWORD.toUpperCase() }, parts)).ok, false);
});

test("an unknown name and a wrong password: same answer, same time, same counting, same work", async () => {
  const results = [];
  for (const identifier of ["deniz-celik", "nobody-here", "nobody", "nobody@example.com", "deniz@example.com", "李小龙", "x".repeat(400)]) {
    const { parts, log, time } = world();
    const answer = await trySignIn({ identifier, password: "wrong-one" }, parts);
    results.push({ answer, time: time(), checks: log.checked.length, counted: log.tries.size });
  }
  for (const result of results) assert.deepEqual(result, { answer: { ok: false, reason: "wrong" }, time: SLOWEST_NO_MS, checks: 1, counted: 1 });
});

test("an unknown name never signs in, whatever the password service says", async () => {
  const { parts } = world();
  parts.checkPassword = async () => ({ user: { id: "somebody" } });
  assert.deepEqual(await trySignIn({ identifier: "nobody-here", password: PASSWORD }, parts), { ok: false, reason: "wrong" });
});

test("too many tries: not even the right password is checked", async () => {
  const { parts, log } = world({ limit: 8 });
  for (let i = 0; i < 8; i++) assert.equal((await trySignIn({ identifier: "deniz-celik", password: `no-${i}` }, parts)).reason, "wrong");
  const checked = log.checked.length;
  assert.deepEqual(await trySignIn({ identifier: "deniz-celik", password: PASSWORD }, parts), { ok: false, reason: "wait" });
  assert.equal(log.checked.length, checked);
});

test("without the table nothing is counted and signing in works; an outage counts for nobody", async () => {
  const open = world({ counts: false });
  assert.equal((await trySignIn({ identifier: "deniz-celik", password: PASSWORD }, open.parts)).ok, true);
  const outage = world({ down: true });
  assert.deepEqual(await trySignIn({ identifier: "deniz-celik", password: PASSWORD }, outage.parts), { ok: false, reason: "down" });
  assert.equal(outage.log.tries.size, 0);
  // Too busy to look at it is not a wrong password either.
  const busy = world();
  busy.parts.checkPassword = async () => ({ failed: "wait" });
  assert.deepEqual(await trySignIn({ identifier: "deniz-celik", password: PASSWORD }, busy.parts), { ok: false, reason: "wait" });
  assert.equal(busy.log.tries.size, 0);
});

test("empty or odd input is a plain wrong, and an email is never counted by its address", async () => {
  for (const input of [{}, { identifier: "deniz-celik", password: "  " }, { identifier: "", password: "x" }, { identifier: ["a"], password: { b: 1 } }, { identifier: "deniz-celik", password: "x".repeat(201) }]) {
    const { parts, log } = world();
    assert.deepEqual(await trySignIn(input, parts), { ok: false, reason: "wrong" });
    assert.equal(log.checked.length, 0);
  }
  const { parts, log } = world();
  await trySignIn({ identifier: "deniz@example.com", password: "x" }, parts);
  assert.deepEqual(log.keys, ["email:#17"]);
});

test("the hash of an address is keyed with a server secret", () => {
  const { keyedHash } = require("../src/lib/sign-in-server.ts");
  const before = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "one";
  const a = keyedHash("203.0.113.9");
  assert.equal(a, keyedHash("203.0.113.9"));
  assert.notEqual(a, keyedHash("203.0.113.8"));
  assert.ok(!a.includes("203"));
  process.env.SUPABASE_SERVICE_ROLE_KEY = "two";
  assert.notEqual(a, keyedHash("203.0.113.9"));
  if (before === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = before;
});

test("no script in the browser holds the session", () => {
  assert.ok(!files.some((f) => /supabase[\\/]client\.ts$/.test(f)));
  for (const file of files) {
    const text = code(file);
    assert.doesNotMatch(text, /createBrowserClient/, file);
    if (!/^["']use client["']/m.test(text)) continue;
    assert.doesNotMatch(text, /@supabase\/|@\/lib\/supabase\/|sign-in-server/, file);
  }
});

test("the service key: only where it is needed", () => {
  const users = files.filter((f) => /createAdminClient\(\)/.test(code(f))).map((f) => f.replace(/\\/g, "/"));
  assert.deepEqual(users.sort(), [
    "app/(marketing)/assessment/actions.ts",
    "app/(marketing)/fms/actions.ts",
    "app/admin/actions.ts",
    "app/admin/clients/[id]/nutrition/page.tsx",
    "app/admin/clients/[id]/page.tsx",
    "app/admin/clients/[id]/view/layout.tsx",
    "app/admin/page.tsx",
    "app/login/actions.ts",
    "lib/fms-data.ts",
    "lib/supabase/admin.ts",
  ]);
});

// ---- Set-Cookie ---------------------------------------------------------------

const DAY = 24 * 60 * 60;
const encode = (session) => "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
const jwt = (exp) => [{ alg: "HS256", typ: "JWT" }, { sub: "u1", role: "authenticated", exp }].map((x) => Buffer.from(JSON.stringify(x)).toString("base64url")).join(".") + ".c2ln";

/** The proxy with a session that ran out: Supabase answers a refresh, the user and their role. */
async function through(pathname, { role = "client" } = {}) {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  const now = Math.floor(Date.now() / 1000);
  const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "deniz@example.com" };
  const fresh = { access_token: jwt(now + 3600), refresh_token: "new-refresh", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user };
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = String(input?.url ?? input);
    calls.push(url);
    const body = url.includes("/token?grant_type=refresh_token") ? fresh : url.includes("/auth/v1/user") ? user : url.includes("/rest/v1/profiles") ? { role } : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const { NextRequest } = require("next/server");
    const { updateSession } = require("../src/lib/supabase/middleware.ts");
    const old = { ...fresh, access_token: jwt(now - 60), refresh_token: "old-refresh", expires_at: now - 60 };
    const request = new NextRequest(`https://www.trainwithalisan.com${pathname}`, { headers: { cookie: `sb-supabase-auth-token=${encode(old)}` } });
    const response = await updateSession(request);
    return { response, cookies: response.headers.getSetCookie().filter((c) => c.includes("auth-token")), calls };
  } finally {
    globalThis.fetch = realFetch;
  }
}

function assertLasting(cookies) {
  const kept = cookies.filter((c) => !/Max-Age=0/i.test(c));
  assert.ok(kept.length >= 1, "the renewed session is sent");
  for (const cookie of kept) {
    const age = Number(/Max-Age=(\d+)/i.exec(cookie)?.[1]);
    assert.ok(age >= 365 * DAY, cookie.replace(/=.*?;/, "=...;"));
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=lax/i);
    assert.match(cookie, /Path=\//i);
  }
}

test("Set-Cookie: the proxy sends a renewed session with a long life", async () => {
  const { response, cookies, calls } = await through("/dashboard");
  assert.equal(response.headers.get("location"), null);
  assert.equal(calls.filter((u) => u.includes("refresh_token")).length, 1);
  assertLasting(cookies);
});

test("Set-Cookie: also when the answer is a redirect, where it used to get lost", async () => {
  for (const [from, role, to] of [["/admin/clients/x", "client", "/dashboard"], ["/login?next=/x", "admin", "/admin"]]) {
    const { response, cookies } = await through(from, { role });
    assert.equal(response.headers.get("location"), `https://www.trainwithalisan.com${to}`, from);
    assertLasting(cookies);
  }
});

test("the server client signs in with the same lasting cookies", () => {
  const { SESSION_COOKIE_OPTIONS } = require("../src/lib/supabase/session-cookies.ts");
  assert.equal(SESSION_COOKIE_OPTIONS.httpOnly, true);
  assert.ok(SESSION_COOKIE_OPTIONS.maxAge >= 365 * DAY && SESSION_COOKIE_OPTIONS.maxAge <= 400 * DAY);
  for (const file of ["lib/supabase/server.ts", "lib/supabase/middleware.ts"]) assert.match(code(file), /cookieOptions: SESSION_COOKIE_OPTIONS/, file);
});

test("signed out: a page inside is remembered, a client's address and the pictures open", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  const { NextRequest } = require("next/server");
  const { updateSession } = require("../src/lib/supabase/middleware.ts");
  const go = async (p) => (await updateSession(new NextRequest(`https://www.trainwithalisan.com${p}`))).headers.get("location")?.replace("https://www.trainwithalisan.com", "") ?? null;
  assert.equal(await go("/dashboard/progress?x=1"), "/login?next=%2Fdashboard%2Fprogress%3Fx%3D1");
  assert.equal(await go("/dashboard"), "/login");
  assert.equal(await go("/no-such/page"), "/login");
  for (const open of ["/berka-kadioglu", "/berka-kadioglu/december-2026", "/nobody-here/aralik-2026", "/preview/december-2026", "/login", "/p/x"]) assert.equal(await go(open), null, open);
});
