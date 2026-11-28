/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The workout's screen wake lock (src/components/workout/use-wake-lock.ts):
// after iOS reloads a background tab, the workout reopens from ?workout=1 with
// no tap, so the request made then is refused. While the workout is open and
// no lock is held or pending, the next pointerdown inside the overlay asks
// again, synchronously. The real hook runs here on a minimal stand-in for
// React's useRef / useCallback / useEffect (one render, effects run at once)
// with a fake navigator.wakeLock and document.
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
const { useWakeLock, WORKOUT_OVERLAY_SELECTOR } = require(HOOK);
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
  const inside = { closest: (sel) => (sel === WORKOUT_OVERLAY_SELECTOR ? {} : null) };
  const outside = { closest: () => null };
  const pointerdown = (target) => {
    for (const l of listeners.filter((x) => x.type === "pointerdown")) l.fn({ type: "pointerdown", target });
  };
  return { calls, listeners, wakeLock, document, inside, outside, pointerdown };
}

const sentinel = () => ({ released: false, release() { this.released = true; return Promise.resolve(); } });
const flush = () => new Promise((resolve) => setImmediate(resolve));

function withBrowser(run) {
  return async () => {
    const b = browser();
    const saved = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { value: { wakeLock: b.wakeLock }, configurable: true, writable: true });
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

test("reloaded from ?workout=1 with no tap: the refused lock is asked again on the first pointerdown inside the overlay", withBrowser(async (b) => {
  const hook = render(true);
  const pd = b.listeners.find((l) => l.type === "pointerdown");
  assert.ok(pd, "a pointerdown listener while the workout is open");
  assert.equal(pd.capture, true, "capture phase");

  hook.requestWakeLock(); // the load-time request (no gesture)
  assert.equal(b.calls.length, 1);
  b.calls[0].reject(Object.assign(new Error("not allowed"), { name: "NotAllowedError" }));
  await flush();

  b.pointerdown(b.inside);
  assert.equal(b.calls.length, 2, "asked again, synchronously inside the pointerdown");
  assert.equal(b.calls[1].type, "screen");

  b.pointerdown(b.inside);
  assert.equal(b.calls.length, 2, "at most one request in flight");

  b.calls[1].resolve(sentinel());
  await flush();
  b.pointerdown(b.inside);
  assert.equal(b.calls.length, 2, "no request while a lock is held");
  hook.unmount();
}));

test("a lock the browser released (page hidden) is asked again on the next tap; taps outside the overlay never ask", withBrowser(async (b) => {
  const hook = render(true);
  hook.requestWakeLock();
  const lock = sentinel();
  b.calls[0].resolve(lock);
  await flush();

  b.pointerdown(b.outside);
  b.pointerdown(null);
  assert.equal(b.calls.length, 1);

  lock.released = true;
  b.pointerdown(b.outside);
  assert.equal(b.calls.length, 1, "outside the overlay: nothing");
  b.pointerdown(b.inside);
  assert.equal(b.calls.length, 2, "released: the next tap inside asks again");
  hook.unmount();
}));

test("never granted (no request yet): the first tap inside the open workout asks", withBrowser(async (b) => {
  const hook = render(true);
  b.pointerdown(b.inside);
  assert.equal(b.calls.length, 1);
  hook.unmount();
}));

test("closed workout: no pointerdown listener; closing removes it and releases the lock", withBrowser(async (b) => {
  const closed = render(false);
  assert.equal(b.listeners.filter((l) => l.type === "pointerdown").length, 0);
  b.pointerdown(b.inside);
  assert.equal(b.calls.length, 0);
  closed.unmount();

  const open = render(true);
  open.requestWakeLock();
  const lock = sentinel();
  b.calls[0].resolve(lock);
  await flush();
  open.unmount();
  assert.equal(b.listeners.filter((l) => l.type === "pointerdown").length, 0, "listener removed");
  assert.equal(lock.released, true, "released on close");
  b.pointerdown(b.inside);
  assert.equal(b.calls.length, 1);
}));

test("the selector matches the overlay's root", () => {
  const overlay = fs.readFileSync(path.join(__dirname, "../src/components/workout/workout-overlay.tsx"), "utf8");
  assert.equal(WORKOUT_OVERLAY_SELECTOR, "[data-twa-workout]");
  assert.match(overlay, /ref=\{rootRef\}\s+data-twa-workout\s/, "the portal root carries data-twa-workout");
});
