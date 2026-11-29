/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The workout's screen wake lock (src/components/workout/use-wake-lock.ts):
// the Start tap asks for it, but a workout that comes back with no tap (iOS
// reloads a background tab and the session resumes from storage) gets a
// refusal. So while workout mode is on and no lock is held or pending, the
// next pointerdown ANYWHERE on the page asks again, synchronously. The real
// hook runs here on a minimal stand-in for React's useRef / useCallback /
// useEffect (one render, effects run at once) with a fake navigator.wakeLock
// and document.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

// --- a one-render React stand-in, only for the hook module -----------------
let effects = [];
const fakeReact = {
  useRef: (current) => ({ current }),
  useCallback: (fn) => fn,
  useEffect: (fn) => effects.push(fn),
};
const HOOK = path.join(__dirname, "../src/components/workout/use-wake-lock.ts");
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "react" && parent && parent.filename === HOOK) return fakeReact;
  return load.call(this, request, parent, isMain);
};
const hookModule = require(HOOK);
const { useWakeLock } = hookModule;
Module._load = load;

function render(active) {
  effects = [];
  const api = useWakeLock(active);
  const cleanups = effects.map((fn) => fn()).filter(Boolean);
  return { ...api, unmount: () => cleanups.forEach((fn) => fn()) };
}

// --- fake browser ----------------------------------------------------------
function browser() {
  const calls = [];
  const listeners = [];
  const wakeLock = {
    request(type) {
      let settle;
      const promise = new Promise((resolve, reject) => (settle = { resolve, reject }));
      calls.push({ type, ...settle });
      return promise;
    },
  };
  const document = {
    visibilityState: "visible",
    addEventListener: (type, fn, capture) => listeners.push({ type, fn, capture }),
    removeEventListener: (type, fn, capture) => {
      const i = listeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === capture);
      if (i >= 0) listeners.splice(i, 1);
    },
  };
  // Targets anywhere on the page: a tick button, the page body, a text node's
  // parent with no closest(), nothing at all. None of them is special.
  const targets = [{ closest: () => null }, { tagName: "BODY" }, {}, null];
  const pointerdown = (target = targets[0]) => {
    for (const l of listeners.filter((x) => x.type === "pointerdown")) l.fn({ type: "pointerdown", target });
  };
  const visible = () => {
    for (const l of listeners.filter((x) => x.type === "visibilitychange")) l.fn({ type: "visibilitychange" });
  };
  return { calls, listeners, wakeLock, document, targets, pointerdown, visible };
}

const sentinel = () => ({ released: false, release() { this.released = true; return Promise.resolve(); } });
const flush = () => new Promise((resolve) => setImmediate(resolve));
const refuse = (call) => call.reject(Object.assign(new Error("not allowed"), { name: "NotAllowedError" }));

function withBrowser(run, { wakeLock = true } = {}) {
  return async () => {
    const b = browser();
    const saved = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", {
      value: wakeLock ? { wakeLock: b.wakeLock } : {},
      configurable: true,
      writable: true,
    });
    globalThis.document = b.document;
    try {
      await run(b);
    } finally {
      if (saved) Object.defineProperty(globalThis, "navigator", saved);
      else delete globalThis.navigator;
      delete globalThis.document;
    }
  };
}

test("the API stays useWakeLock(active) → { requestWakeLock, releaseWakeLock }; the overlay selector is gone", () => {
  assert.deepEqual(Object.keys(hookModule).sort(), ["useWakeLock"]);
  const src = fs.readFileSync(HOOK, "utf8");
  assert.doesNotMatch(src, /WORKOUT_OVERLAY_SELECTOR|data-twa-workout|closest\(/, "no overlay selector");
  assert.doesNotMatch(src, /\?workout/, "no ?workout=1 in the docs either");
  assert.match(src, /"wakeLock" in navigator/, "feature-detected");
  assert.match(src, /\.request\("screen"\)/);
});

test("a refused lock is asked again on the next pointerdown anywhere on the page, in the capture phase", withBrowser(async (b) => {
  const hook = render(true);
  const pd = b.listeners.filter((l) => l.type === "pointerdown");
  assert.equal(pd.length, 1, "one pointerdown listener while workout mode is on");
  assert.equal(pd[0].capture, true, "capture phase");

  hook.requestWakeLock(); // the resume-time request (no gesture)
  assert.equal(b.calls.length, 1);
  refuse(b.calls[0]);
  await flush();

  b.pointerdown(b.targets[1]);
  assert.equal(b.calls.length, 2, "asked again, synchronously inside the pointerdown");
  assert.equal(b.calls[1].type, "screen");
  refuse(b.calls[1]);
  await flush();

  // Every kind of target asks (nothing is filtered by where the tap lands).
  for (const target of b.targets) {
    const before = b.calls.length;
    b.pointerdown(target);
    assert.equal(b.calls.length, before + 1, `a tap on ${JSON.stringify(target)} asks`);
    refuse(b.calls[before]);
    await flush();
  }
  hook.unmount();
}));

test("at most one request in flight, none while a lock is held", withBrowser(async (b) => {
  const hook = render(true);
  b.pointerdown();
  assert.equal(b.calls.length, 1, "never granted: the first tap asks");
  b.pointerdown();
  b.pointerdown(null);
  hook.requestWakeLock();
  b.visible();
  assert.equal(b.calls.length, 1, "at most one request in flight");

  b.calls[0].resolve(sentinel());
  await flush();
  for (const target of b.targets) b.pointerdown(target);
  b.visible();
  hook.requestWakeLock();
  assert.equal(b.calls.length, 1, "no request while a lock is held");
  hook.unmount();
}));

test("a lock the browser released (page hidden) is asked again on the next tap and on visible", withBrowser(async (b) => {
  const hook = render(true);
  hook.requestWakeLock();
  const lock = sentinel();
  b.calls[0].resolve(lock);
  await flush();

  lock.released = true; // the browser dropped it
  b.pointerdown();
  assert.equal(b.calls.length, 2, "released: the next tap asks again");
  const again = sentinel();
  b.calls[1].resolve(again);
  await flush();
  b.pointerdown();
  assert.equal(b.calls.length, 2);

  again.released = true;
  b.visible();
  assert.equal(b.calls.length, 3, "visibilitychange → visible asks again too");
  b.document.visibilityState = "hidden";
  b.calls[2].resolve(sentinel());
  await flush();
  hook.unmount();
}));

test("workout mode off: no listener at all, taps never ask", withBrowser(async (b) => {
  const off = render(false);
  assert.equal(b.listeners.length, 0, "no pointerdown or visibilitychange listener while inactive");
  for (const target of b.targets) b.pointerdown(target);
  b.visible();
  assert.equal(b.calls.length, 0);
  off.unmount();
}));

test("unmount removes the listeners and releases the lock; a late grant after release is let go", withBrowser(async (b) => {
  const on = render(true);
  on.requestWakeLock();
  const lock = sentinel();
  b.calls[0].resolve(lock);
  await flush();
  on.unmount();
  assert.equal(b.listeners.length, 0, "listeners removed");
  assert.equal(lock.released, true, "released on unmount");
  b.pointerdown();
  assert.equal(b.calls.length, 1, "no request after unmount");

  // Finish while a request is still pending: the grant is released at once.
  const again = render(true);
  b.pointerdown();
  assert.equal(b.calls.length, 2);
  again.releaseWakeLock();
  const late = sentinel();
  b.calls[1].resolve(late);
  await flush();
  assert.equal(late.released, true, "a grant that arrives after release is released");
  again.unmount();
}));

test("no Wake Lock API: silent, nothing thrown", withBrowser(async (b) => {
  const hook = render(true);
  assert.doesNotThrow(() => hook.requestWakeLock());
  assert.doesNotThrow(() => b.pointerdown());
  assert.doesNotThrow(() => hook.releaseWakeLock());
  assert.equal(b.calls.length, 0);
  hook.unmount();
}, { wakeLock: false }));

test("a request that throws synchronously is silent and can be asked again", withBrowser(async (b) => {
  let throws = true;
  const request = b.wakeLock.request;
  b.wakeLock.request = function (type) {
    if (throws) throw new Error("boom");
    return request.call(this, type);
  };
  const hook = render(true);
  assert.doesNotThrow(() => hook.requestWakeLock());
  throws = false;
  b.pointerdown();
  assert.equal(b.calls.length, 1, "not stuck as pending after a throw");
  hook.unmount();
}));
