/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Workout mode UI (src/components/workout): cheap static guards on the source
// plus the storage helper and the server render. The logic itself is tested
// in tests/workout.test.cjs.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../src");
const DIR = path.join(SRC, "components/workout");
const read = (file) => fs.readFileSync(file, "utf8");
const FILES = fs
  .readdirSync(DIR)
  .filter((name) => /\.tsx?$/.test(name))
  .map((name) => ({ name, src: read(path.join(DIR, name)) }));
/** The source without comments (the guards look at code, not at the docs). */
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const source = (name) => {
  const file = FILES.find((f) => f.name === name);
  assert.ok(file, `src/components/workout/${name} exists`);
  return file.src;
};

/** The body of `function <name>(...) {` up to its closing brace at the same indent. */
function functionBody(src, name) {
  const start = src.search(new RegExp(`\\n(\\s*)function ${name}\\(`));
  assert.ok(start >= 0, `function ${name} found`);
  const indent = src.slice(start + 1).match(/^\s*/)[0];
  const end = src.indexOf(`\n${indent}}`, start + 1);
  return src.slice(start, end);
}

test("localStorage is only touched in the storage helper", () => {
  const touching = FILES.filter((f) => /localStorage/.test(code(f.src))).map((f) => f.name);
  assert.deepEqual(touching, ["workout-storage.ts"]);
  // Nothing else in the app reads the workout's keys either.
  for (const file of ["components/programme-view/programme-view.tsx", "app/p/[token]/page.tsx", "app/dashboard/[programId]/programme-detail-content.tsx"]) {
    assert.doesNotMatch(code(read(path.join(SRC, file))), /localStorage/, `${file} touches localStorage`);
  }
});

test('the "twa-workout:v1:" key prefix comes from lib/workout.ts only', () => {
  for (const { name, src } of FILES) assert.doesNotMatch(code(src), /twa-workout:/, `${name} builds its own storage key`);
  assert.match(source("workout-storage.ts"), /workoutStorageKey/);
  assert.match(read(path.join(SRC, "lib/workout.ts")), /`twa-workout:v\$\{WORKOUT_STORAGE_VERSION\}:\$\{scope\}:\$\{dayNumber\}`/);
});

// A localStorage stand-in that counts every access.
function fakeStorage({ throws = false } = {}) {
  const data = new Map();
  const calls = [];
  const op = (name, fn) => (...args) => {
    calls.push(name);
    if (throws) throw new Error("SecurityError");
    return fn(...args);
  };
  return {
    data,
    calls,
    storage: {
      getItem: op("getItem", (k) => (data.has(k) ? data.get(k) : null)),
      setItem: op("setItem", (k, v) => void data.set(k, String(v))),
      removeItem: op("removeItem", (k) => void data.delete(k)),
    },
  };
}

function withWindow(storage, run) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  let reads = 0;
  globalThis.window = {
    get localStorage() {
      reads++;
      return storage;
    },
  };
  try {
    return run(() => reads);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else delete globalThis.window;
  }
}

const W = require("../src/lib/workout.ts");
const store = require("../src/components/workout/workout-storage.ts");
const T0 = 1_700_000_000_000;
const NAMES = ["Clamshell", "Hip Flexor Stretch"];
const FP = W.dayFingerprint(NAMES);

test("the storage helper never touches localStorage for a null (or empty) scope", () => {
  const fake = fakeStorage();
  withWindow(fake.storage, (reads) => {
    const session = W.newSession(2, T0);
    for (const scope of [null, ""]) {
      assert.equal(store.readStoredSession(scope, 1, { fingerprint: FP, total: 2, now: T0 }), null);
      store.writeStoredSession(scope, 1, session, FP);
      store.removeStoredSession(scope, 1);
    }
    assert.equal(reads(), 0, "window.localStorage was read");
  });
  assert.deepEqual(fake.calls, []);
});

test("the storage helper keeps positions under the lib key, drops bad entries and never throws", () => {
  const fake = fakeStorage();
  withWindow(fake.storage, () => {
    const asks = NAMES.map((name, i) => W.exerciseAsk({ name, sets: 1, reps: i ? "30 sec" : "10", instructions: null }));
    const session = W.workoutStep(W.newSession(2, T0), { type: "primary", now: T0 + 1000 }, asks);
    store.writeStoredSession("prog-1", 2, session, FP);
    const key = W.workoutStorageKey("prog-1", 2);
    assert.deepEqual([...fake.data.keys()], [key]);
    assert.deepEqual(store.readStoredSession("prog-1", 2, { fingerprint: FP, total: 2, now: T0 + 2000 }), session);

    // Another day's exercises (fingerprint): not used, and removed.
    assert.equal(store.readStoredSession("prog-1", 2, { fingerprint: W.dayFingerprint(["Other"]), total: 1, now: T0 + 2000 }), null);
    assert.equal(fake.data.has(key), false, "an unusable entry is removed");

    fake.data.set(key, "{not json");
    assert.equal(store.readStoredSession("prog-1", 2, { fingerprint: FP, total: 2, now: T0 }), null);
    assert.equal(fake.data.has(key), false);

    store.writeStoredSession("prog-1", 2, session, FP);
    store.removeStoredSession("prog-1", 2);
    assert.equal(fake.data.size, 0);
  });

  // Safari private mode / blocked storage: every call throws, the helper does not.
  const broken = fakeStorage({ throws: true });
  withWindow(broken.storage, () => {
    const session = W.newSession(2, T0);
    assert.doesNotThrow(() => store.writeStoredSession("p", 1, session, FP));
    assert.equal(store.readStoredSession("p", 1, { fingerprint: FP, total: 2, now: T0 }), null);
    assert.doesNotThrow(() => store.removeStoredSession("p", 1));
  });
  // The accessor itself throwing (blocked site data).
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  globalThis.window = {
    get localStorage() {
      throw new Error("SecurityError");
    },
  };
  try {
    assert.equal(store.readStoredSession("p", 1, { fingerprint: FP, total: 2, now: T0 }), null);
    assert.doesNotThrow(() => store.writeStoredSession("p", 1, W.newSession(2, T0), FP));
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else delete globalThis.window;
  }
});

test("persistence goes through the helper: read after mount, saved after actions, pagehide and hidden", () => {
  const hook = source("use-workout-session.ts");
  assert.match(hook, /from "\.\/workout-storage"/);
  assert.match(hook, /useEffect\(\(\) => \{\s*const now = Date\.now\(\);\s*const session = total > 0 \? readStoredSession\(/, "storage is read in an effect (after mount)");
  assert.match(hook, /addEventListener\("pagehide"/);
  assert.match(hook, /visibilityState === "hidden"/);
  assert.match(hook, /removeStoredSession\(scope, dayNumber\)/);
});

test("the screen wake lock is requested synchronously inside the Start / Continue handlers", () => {
  const lock = source("use-wake-lock.ts");
  assert.match(lock, /\.request\("screen"\)/);
  assert.match(lock, /navigator\.wakeLock/);
  assert.match(lock, /"wakeLock" in navigator/, "feature-detected");
  assert.match(lock, /\.catch\(/, "a refusal is silent");
  assert.match(lock, /visibilityState === "visible"\) requestWakeLock\(\)/, "taken again when the page is visible again");
  const entry = source("workout-entry.tsx");
  for (const handler of ["onStart", "onContinue", "onBegin", "onStartOver"]) {
    const body = functionBody(entry, handler);
    assert.match(body, /\{\s*requestWakeLock\(\);/, `${handler} requests the wake lock first`);
    assert.doesNotMatch(body, /\bawait\b/, `${handler} awaits before the wake lock`);
  }
  assert.match(entry, /onClick=\{onStart\}/);
  assert.match(entry, /onClick=\{onContinue\}/);
  assert.match(functionBody(entry, "hide"), /releaseWakeLock\(\)/, "released on close");
});

test("the overlay and its sheets are modal dialogs", () => {
  const overlay = source("workout-overlay.tsx");
  assert.match(overlay, /role="dialog"/);
  assert.match(overlay, /aria-modal="true"/);
  assert.match(overlay, /aria-label=\{t\(lang, "wo\.dialog", \{ day: day\.title \}\)\}/);
  assert.match(overlay, /createPortal\(/);
  assert.match(overlay, /className="fixed inset-0 z-\[60\]/, "above the sticky day tabs");
  const sheets = source("workout-sheets.tsx");
  assert.match(sheets, /role="dialog"/);
  assert.match(sheets, /aria-modal="true"/);
  const modal = source("use-modal.ts");
  assert.match(modal, /event\.key === "Escape"/);
  assert.match(modal, /event\.key !== "Tab"/);
  assert.match(modal, /position = "fixed"/, "iOS-safe scroll lock");
  assert.match(modal, /window\.scrollTo\(\{ left: x, top: y/, "the scroll position is restored");
});

test("history: ?workout=1 is pushed with a null state, closing goes back or replaces", () => {
  const entry = source("workout-entry.tsx");
  assert.match(entry, /window\.history\.pushState\(null, "", url\)/);
  assert.match(entry, /window\.history\.replaceState\(null, "", url\)/);
  assert.match(entry, /window\.history\.back\(\)/);
  assert.match(entry, /addEventListener\("popstate"/);
  assert.doesNotMatch(entry, /router\.(push|replace)\(/, "no Next navigation (it would refetch the page)");
});

test("the progress bar shows no numbers and is labelled", () => {
  const parts = source("workout-parts.tsx");
  assert.match(parts, /role="progressbar"/);
  for (const attr of ["aria-label=\\{label\\}", "aria-valuemin=\\{0\\}", "aria-valuemax=\\{100\\}", "aria-valuenow=\\{percent\\}"]) {
    assert.match(parts, new RegExp(attr));
  }
});

test("theme: tokens only, never text-white, no hardcoded colours", () => {
  for (const { name, src } of FILES) {
    assert.doesNotMatch(src, /text-white/, `${name} uses text-white`);
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, `${name} hardcodes a colour`);
    assert.doesNotMatch(src, /\b(bg|text|border|stroke|fill)-(black|white|gray|zinc|neutral|stone|green|red)\b/, `${name} uses a raw palette colour`);
  }
  // Solid fills carry their own foreground token.
  for (const { name, src } of FILES) {
    for (const m of src.matchAll(/[`"][^`"]*\bbg-brand-solid\b[^`"]*[`"]/g)) {
      assert.match(m[0], /text-brand-solid-fg/, `${name}: a bg-brand-solid without text-brand-solid-fg`);
    }
  }
});

test("DOM names use the twa- prefix and no ad-blocker words", () => {
  const bad = /marketing|(^|-)(ad|ads|banner|promo|sponsor|popup)(-|$)/i;
  for (const { name, src } of FILES) {
    for (const [, attr] of src.matchAll(/\b(data-[\w-]+)/g)) {
      assert.match(attr, /^data-twa-/, `${name}: ${attr} without the twa- prefix`);
      assert.doesNotMatch(attr.slice(9), bad, `${name}: ${attr}`);
    }
    for (const [, id] of src.matchAll(/\bid="([^"]+)"/g)) assert.doesNotMatch(id, bad, `${name}: id ${id}`);
  }
});

test("every wo.* key the workout uses exists in English and Turkish", () => {
  const i18n = read(path.join(SRC, "lib/i18n.ts"));
  const en = i18n.slice(i18n.indexOf("const en: Dict = {"), i18n.indexOf("const tr: Dict = {"));
  const tr = i18n.slice(i18n.indexOf("const tr: Dict = {"));
  const used = new Set(FILES.flatMap(({ src }) => [...src.matchAll(/"((?:wo|view|prog)\.[\w.]+)"/g)].map((m) => m[1])));
  assert.ok(used.size > 50, "the workout's keys were found");
  for (const key of used) {
    assert.ok(en.includes(`"${key}":`), `${key} missing in en`);
    assert.ok(tr.includes(`"${key}":`), `${key} missing in tr`);
  }
});

test("the callers pass the storage scope: program id on the client's dashboard, memory only for staff", () => {
  const content = read(path.join(SRC, "app/dashboard/[programId]/programme-detail-content.tsx"));
  assert.match(content, /workoutScope=\{readOnly \? null : program\.id\}/);
});

test("the server renders the Start button and never reads storage while rendering", () => {
  const React = require("react");
  const { renderToString } = require("react-dom/server");
  const WorkoutEntry = require("../src/components/workout/workout-entry.tsx").default;
  const day = {
    title: "Lower body",
    exercises: [
      { key: "1-1", name: "Clamshell", dose: "3 × 8–12", sets: 3, reps: "8-12 reps each side", videoId: null, externalUrl: null, instructions: null },
    ],
  };
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  let touched = 0;
  globalThis.window = {
    get localStorage() {
      touched++;
      throw new Error("read during render");
    },
  };
  try {
    for (const lang of ["en", "tr"]) {
      const html = renderToString(React.createElement(WorkoutEntry, { lang, day, dayNumber: 1, scope: "prog-1" }));
      assert.match(html, /data-twa-workout-entry/);
      assert.ok(html.includes(lang === "en" ? "Start workout" : "Antrenmana başla"), `${lang}: the Start button`);
      assert.doesNotMatch(html, /role="dialog"/, "the overlay is closed on the server");
    }
    const empty = renderToString(React.createElement(WorkoutEntry, { lang: "en", day: { title: "x", exercises: [] }, dayNumber: 1, scope: null }));
    assert.equal(empty, "", "a day without exercises has no workout");
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else delete globalThis.window;
  }
  assert.equal(touched, 0);
});
