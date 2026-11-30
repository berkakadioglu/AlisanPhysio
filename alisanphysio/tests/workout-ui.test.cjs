/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Workout mode inside the programme list (src/components/workout +
// src/components/programme-view): cheap static guards on EVERY file of those
// two directories (whatever files end up there), the storage helper with a
// fake localStorage, the i18n copy and the WhatsApp link. The logic itself is
// tested in tests/workout.test.cjs, the list's render in
// tests/workout-list.test.cjs, the wake lock in tests/wake-lock.test.cjs.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../src");
const read = (file) => fs.readFileSync(file, "utf8");
const readSrc = (rel) => read(path.join(SRC, rel));

/** Every .ts / .tsx file under `rel` (recursive), read when the test runs. */
function filesIn(rel) {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry.name)) out.push({ name: path.relative(SRC, full).split(path.sep).join("/"), src: read(full) });
    }
  };
  walk(path.join(SRC, rel));
  return out;
}
const WORKOUT_DIRS = ["components/workout", "components/programme-view"];
const workoutFiles = () => {
  const files = WORKOUT_DIRS.flatMap(filesIn);
  assert.ok(files.some((f) => f.name === "components/workout/workout-storage.ts"), "the directories were scanned");
  return files;
};
/** The source without comments (the guards look at code, not at the docs). */
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

// ---------------------------------------------------------------------------
// Storage: one helper, keys from lib/workout only

test("round 1's overlay is gone", () => {
  for (const name of [
    "workout-overlay.tsx",
    "start-screen.tsx",
    "exercise-screen.tsx",
    "finish-screen.tsx",
    "workout-sheets.tsx",
    "use-modal.ts",
    "workout-dock.tsx",
    "workout-entry.tsx",
    "use-workout-session.ts",
    "workout-parts.tsx",
  ]) {
    assert.equal(fs.existsSync(path.join(SRC, "components/workout", name)), false, `components/workout/${name} still exists`);
  }
});

test("localStorage is touched only in components/workout/workout-storage.ts", () => {
  const touching = workoutFiles()
    .filter((f) => /localStorage/.test(code(f.src)))
    .map((f) => f.name);
  assert.deepEqual(touching, ["components/workout/workout-storage.ts"]);
  for (const rel of ["app/p/[token]/page.tsx", "app/dashboard/[programId]/programme-detail-content.tsx"]) {
    assert.doesNotMatch(code(readSrc(rel)), /localStorage/, `${rel} touches localStorage`);
  }
});

test('no "twa-workout" key literal in src/components: the keys come from lib/workout.ts only', () => {
  for (const { name, src } of filesIn("components")) {
    const c = code(src);
    assert.doesNotMatch(c, /twa-workout(-log)?:/, `${name} builds a workout storage key`);
    assert.doesNotMatch(c, /["'`]twa-workout(-log)?(["'`]|\$\{)/, `${name} has a "twa-workout" key literal`);
  }
  const lib = readSrc("lib/workout.ts");
  assert.match(lib, /`twa-workout:v\$\{WORKOUT_STORAGE_VERSION\}:\$\{scope\}:\$\{dayNumber\}`/);
  assert.match(lib, /`twa-workout-log:v1:\$\{scope\}`/);
  const storageSrc = readSrc("components/workout/workout-storage.ts");
  assert.match(storageSrc, /\bworkoutStorageKey\(/);
  assert.match(storageSrc, /\bworkoutLogKey\(/);
});

// A localStorage stand-in (getItem / setItem / removeItem / key / length) that
// counts every access.
function fakeStorage({ throws = false } = {}) {
  const data = new Map();
  const calls = [];
  const op = (name, fn) => (...args) => {
    calls.push(name);
    if (throws) throw new Error("SecurityError");
    return fn(...args);
  };
  const storage = {
    getItem: op("getItem", (k) => (data.has(k) ? data.get(k) : null)),
    setItem: op("setItem", (k, v) => void data.set(String(k), String(v))),
    removeItem: op("removeItem", (k) => void data.delete(k)),
    key: op("key", (i) => [...data.keys()][i] ?? null),
    get length() {
      return op("length", () => data.size)();
    },
  };
  return { data, calls, storage };
}

function withWindow(windowValue, run) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  globalThis.window = windowValue;
  try {
    return run();
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else delete globalThis.window;
  }
}
/** window.localStorage = storage, counting the accessor reads. */
function withStorage(storage, run) {
  let reads = 0;
  return withWindow(
    {
      get localStorage() {
        reads++;
        return storage;
      },
    },
    () => run(() => reads),
  );
}

const W = require("../src/lib/workout.ts");
const store = require("../src/components/workout/workout-storage.ts");
const T0 = 1_700_000_000_000;
const NAMES = ["Clamshell", "Hip Flexor Stretch"];
const FP = W.dayFingerprint(NAMES);
const ASKS = NAMES.map((name, i) => W.exerciseAsk({ name, sets: 3, reps: i ? "30 sec" : "10", instructions: null }));
const DAY = { dayNumber: 2, dayTitle: "Lower body" };
/** One set of the first exercise ticked: a running session with no Up next card. */
const running = () => W.workoutStep(W.newSession(ASKS, T0), { type: "tick", position: 0, box: 0, now: T0 + 60_000 }, ASKS);

/** Every helper call, for one scope. */
function everyCall(scope) {
  const session = running();
  return [
    store.readStoredWorkout(scope, 2, FP, ASKS),
    store.writeStoredWorkout(scope, 2, session, FP),
    store.removeStoredWorkout(scope, 2),
    store.readWorkoutLog(scope),
    store.writeWorkoutLog(scope, [W.singleDoneEntry(DAY, T0)]),
    store.removeLegacyWorkouts(scope),
  ];
}

test("a null or empty scope (staff view-as-client) never touches storage, in all six helpers", () => {
  const fake = fakeStorage();
  fake.data.set("twa-workout:v1:prog-1:1", "{}");
  withStorage(fake.storage, (reads) => {
    for (const scope of [null, ""]) {
      const [session, , , log] = everyCall(scope);
      assert.equal(session, null);
      assert.deepEqual(log, []);
    }
    assert.equal(reads(), 0, "window.localStorage was read");
  });
  assert.deepEqual(fake.calls, []);
  assert.deepEqual([...fake.data.keys()], ["twa-workout:v1:prog-1:1"], "removeLegacyWorkouts(null) removed nothing");
});

test("a v2 session round trip under the lib key", () => {
  const fake = fakeStorage();
  withStorage(fake.storage, () => {
    const session = running();
    assert.equal(session.ticks[0], 1, "one set ticked");
    store.writeStoredWorkout("prog-1", 2, session, FP);
    const key = W.workoutStorageKey("prog-1", 2);
    assert.equal(key, "twa-workout:v2:prog-1:2");
    assert.deepEqual([...fake.data.keys()], [key]);
    assert.equal(fake.data.get(key), W.serializeSession(session, FP), "positions only, via serializeSession");
    assert.equal(JSON.parse(fake.data.get(key)).v, 2);
    assert.deepEqual(store.readStoredWorkout("prog-1", 2, FP, ASKS), session);
    assert.equal(store.readStoredWorkout("prog-1", 3, FP, ASKS), null, "another day's key is empty");
    assert.equal(store.readStoredWorkout("other", 2, FP, ASKS), null, "another program's key is empty");

    store.removeStoredWorkout("prog-1", 2);
    assert.equal(fake.data.size, 0);
    assert.equal(store.readStoredWorkout("prog-1", 2, FP, ASKS), null);
  });
});

test("an unusable stored session (another day's exercises, broken JSON, round 1's shape) is removed", () => {
  const fake = fakeStorage();
  withStorage(fake.storage, () => {
    const key = W.workoutStorageKey("prog-1", 2);
    const session = running();

    store.writeStoredWorkout("prog-1", 2, session, W.dayFingerprint(["Other"]));
    assert.equal(store.readStoredWorkout("prog-1", 2, FP, ASKS), null, "another fingerprint: not used");
    assert.equal(fake.data.has(key), false, "and removed");

    fake.data.set(key, "{not json");
    assert.equal(store.readStoredWorkout("prog-1", 2, FP, ASKS), null);
    assert.equal(fake.data.has(key), false, "broken JSON is removed");

    const v1 = JSON.parse(W.serializeSession(session, FP));
    v1.v = 1;
    fake.data.set(key, JSON.stringify(v1));
    assert.equal(store.readStoredWorkout("prog-1", 2, FP, ASKS), null);
    assert.equal(fake.data.has(key), false, "a version 1 shape is removed");

    fake.data.set(key, JSON.stringify({ v: 1, fingerprint: FP, index: 0, set: 1, startedAt: T0 }));
    assert.equal(store.readStoredWorkout("prog-1", 2, FP, ASKS), null);
    assert.equal(fake.data.has(key), false, "round 1's overlay session is removed");
  });
});

test("the workout log round trip under its key, newest first", () => {
  const fake = fakeStorage();
  withStorage(fake.storage, () => {
    assert.deepEqual(store.readWorkoutLog("prog-1"), [], "no log yet");
    const first = W.finishEntry(running(), ASKS, DAY, T0 + 120_000);
    assert.ok(first, "a finished entry");
    const log1 = W.addLogEntry(store.readWorkoutLog("prog-1"), first);
    store.writeWorkoutLog("prog-1", log1);
    const key = W.workoutLogKey("prog-1");
    assert.equal(key, "twa-workout-log:v1:prog-1");
    assert.deepEqual([...fake.data.keys()], [key]);
    assert.deepEqual(store.readWorkoutLog("prog-1"), log1);

    const second = W.singleDoneEntry({ dayNumber: 3, dayTitle: "Mobility" }, T0 + 86_400_000);
    store.writeWorkoutLog("prog-1", W.addLogEntry(store.readWorkoutLog("prog-1"), second));
    assert.deepEqual(store.readWorkoutLog("prog-1"), [second, first]);
    assert.deepEqual(store.readWorkoutLog("other"), [], "per program");

    fake.data.set(key, "[broken");
    assert.deepEqual(store.readWorkoutLog("prog-1"), [], "a broken log reads as empty");
  });
});

test("removeLegacyWorkouts(scope) removes every twa-workout:v1: key of any scope and keeps the rest", () => {
  const fake = fakeStorage();
  const legacy = ["twa-workout:v1:prog-1:1", "twa-workout:v1:prog-1:2", "twa-workout:v1:other-prog:3", "twa-workout:v1:0123456789abcdef:1"];
  const kept = [W.workoutStorageKey("prog-1", 1), W.workoutStorageKey("other-prog", 3), W.workoutLogKey("prog-1"), "theme", "lang", "twa-workout-log:v1:other-prog"];
  for (const key of [legacy[0], kept[0], legacy[1], kept[2], legacy[2], kept[3], legacy[3], kept[1], kept[4], kept[5]]) fake.data.set(key, "x");
  withStorage(fake.storage, () => store.removeLegacyWorkouts("prog-1"));
  assert.deepEqual([...fake.data.keys()].sort(), [...kept].sort());
  assert.deepEqual(fake.calls.filter((c) => c === "removeItem").length, legacy.length);
});

test("storage that throws on every call, or an accessor that throws, never makes the helper throw", () => {
  const broken = fakeStorage({ throws: true });
  withStorage(broken.storage, () => {
    let results;
    assert.doesNotThrow(() => (results = everyCall("prog-1")));
    assert.equal(results[0], null);
    assert.deepEqual(results[3], []);
  });
  assert.ok(broken.calls.length >= 5, "the throwing storage was really used");

  withWindow(
    {
      get localStorage() {
        throw new Error("SecurityError");
      },
    },
    () => {
      let results;
      assert.doesNotThrow(() => (results = everyCall("prog-1")));
      assert.equal(results[0], null);
      assert.deepEqual(results[3], []);
    },
  );

  // No window at all (server render).
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  delete globalThis.window;
  try {
    assert.doesNotThrow(() => everyCall("prog-1"));
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
  }
});

// ---------------------------------------------------------------------------
// Workout mode lives in the list: no URL state, no history entries

test("no ?workout URL, no history entries, no popstate in workout mode", () => {
  // The day list's navigation (programme-view.tsx: ?day=N, back to the list) is
  // the ONE place with history entries; workout mode itself never adds any.
  const DAY_NAVIGATION = "components/programme-view/programme-view.tsx";
  let navigation = 0;
  for (const { name, src } of workoutFiles()) {
    const c = code(src);
    assert.doesNotMatch(c, /\?workout\b/, `${name}: ?workout`);
    assert.doesNotMatch(c, /searchParams\.set\(\s*["'`]workout["'`]/, `${name}: searchParams.set("workout"`);
    assert.doesNotMatch(c, /\.set\(\s*["'`]workout["'`]/, `${name}: sets a "workout" param`);
    if (name === DAY_NAVIGATION) {
      navigation++;
      // Only the day number goes in the address, never the workout.
      for (const m of c.matchAll(/searchParams\.(?:set|append)\(\s*["'`](\w+)["'`]/g)) assert.equal(m[1], "day", `${name} sets ?${m[1]}`);
      continue;
    }
    assert.doesNotMatch(c, /history\.pushState/, `${name}: history.pushState`);
    assert.doesNotMatch(c, /["'`]popstate["'`]|onpopstate/, `${name}: popstate`);
  }
  assert.equal(navigation, 1, "the day navigation file was scanned");
  // The hook and every other workout file: no history at all.
  for (const { name, src } of filesIn("components/workout")) {
    assert.doesNotMatch(code(src), /history\.(pushState|replaceState|back)|["'`]popstate["'`]/, `${name} touches the history`);
  }
});

// ---------------------------------------------------------------------------
// Theme and DOM names

/**
 * The contents of every "..." and `...` literal (and '...' with `single`), in
 * separate passes, so the strings inside a template's ${...} are seen too.
 */
const stringLiterals = (src, single = true) => [
  ...[...src.matchAll(/"([^"\n]*)"/g)].map((m) => m[1]),
  ...(single ? [...src.matchAll(/'([^'\n]*)'/g)].map((m) => m[1]) : []),
  ...[...src.matchAll(/`([^`]*)`/g)].map((m) => m[1]),
];

test("theme: tokens only, never text-white, no hardcoded colours, solid fills carry their foreground", () => {
  for (const { name, src } of workoutFiles()) {
    const c = code(src);
    assert.doesNotMatch(c, /\btext-white\b/, `${name} uses text-white`);
    assert.doesNotMatch(c, /#[0-9a-fA-F]{3,8}\b/, `${name} hardcodes a hex colour`);
    assert.doesNotMatch(c, /\brgba?\(/, `${name} hardcodes an rgb() colour`);
    assert.doesNotMatch(c, /\b(bg|text|border|stroke|fill)-(black|white|gray|zinc|neutral|stone|green|red)\b/, `${name} uses a raw palette colour`);
    // Not '...' over a whole file: an apostrophe in JSX text would pair up wrongly.
    for (const literal of stringLiterals(c, false)) {
      if (!/\bbg-(brand-solid|\[var\(--brand-solid\)\])(?![\w-])/.test(literal)) continue;
      assert.match(literal, /text-(brand-solid-fg|\[var\(--brand-solid-fg\)\])/, `${name}: ${literal} has bg-brand-solid without text-brand-solid-fg`);
    }
  }
});

/** The value of every className attribute (a "..." string, or the {...} expression) and of every *Class / *ClassName / *classes constant. */
function classValues(src) {
  const out = [];
  for (const m of src.matchAll(/\bclassName=/g)) {
    let i = m.index + m[0].length;
    if (src[i] === '"') {
      out.push(src.slice(i + 1, src.indexOf('"', i + 1)));
      continue;
    }
    if (src[i] !== "{") continue;
    let depth = 0;
    const start = i;
    for (; i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}" && --depth === 0) break;
    }
    out.push(...stringLiterals(src.slice(start, i + 1)));
  }
  for (const m of src.matchAll(/\b\w*(?:Class|ClassName|classes|Classes)\s*=\s*("([^"\n]*)"|`([^`]*)`)/g)) out.push(m[2] ?? m[3]);
  return out;
}

test("DOM names: data-twa-* attributes only, no marketing or ad-blocker words in data names, ids and class names", () => {
  const bad = /marketing|(^|-)(ad|ads|banner|promo|sponsor|popup)(-|$)/i;
  let dataNames = 0;
  let classWords = 0;
  for (const { name, src } of workoutFiles()) {
    const c = code(src);
    for (const [, attr] of c.matchAll(/\b(data-[\w-]+)/g)) {
      dataNames++;
      assert.match(attr, /^data-twa-/, `${name}: ${attr} without the twa- prefix`);
      assert.doesNotMatch(attr.slice("data-twa-".length), bad, `${name}: ${attr}`);
    }
    for (const m of c.matchAll(/\bid=(?:"([^"]+)"|\{\s*"([^"]+)"\s*\}|\{\s*`([^`]+)`\s*\})/g)) {
      const id = m[1] ?? m[2] ?? m[3];
      assert.doesNotMatch(id, bad, `${name}: id ${id}`);
      for (const word of id.split(/\$\{[^}]*\}/)) assert.doesNotMatch(word, bad, `${name}: id ${id}`);
    }
    for (const value of classValues(c)) {
      for (const word of value.replace(/\$\{[^}]*\}/g, " ").split(/[\s:]+/).filter(Boolean)) {
        classWords++;
        assert.doesNotMatch(word, bad, `${name}: class ${word}`);
      }
    }
  }
  assert.ok(dataNames > 0 && classWords > 20, `names were found (data ${dataNames}, class words ${classWords})`);
});

// ---------------------------------------------------------------------------
// i18n

const i18nSource = readSrc("lib/i18n.ts").replace(/\r\n/g, "\n");
/** A dictionary block of lib/i18n.ts as [key, value] pairs (keys sit at the start of their line). */
function dictionary(name) {
  const start = i18nSource.indexOf(`const ${name}: Dict = {`);
  const end = i18nSource.indexOf("\n};", start);
  assert.ok(start >= 0 && end > start, `dictionary ${name} found`);
  const body = i18nSource.slice(start, end);
  const list = [...body.matchAll(/^\s*"([^"]+)"\s*:\s*\n?\s*("(?:[^"\\]|\\.)*")/gm)].map((m) => [m[1], JSON.parse(m[2])]);
  assert.equal(list.length, [...body.matchAll(/^\s*"([^"]+)"\s*:/gm)].length, `all ${name} entries parsed`);
  return new Map(list);
}
const EN = dictionary("en");
const TR = dictionary("tr");

test('every "wo.*" / "view.*" / "prog.*" key the two directories use exists in en and tr', () => {
  const used = new Set();
  for (const { src } of workoutFiles()) {
    for (const m of code(src).matchAll(/["']((?:wo|view|prog)\.[\w.]+)["']/g)) {
      if (!m[1].endsWith(".")) used.add(m[1]); // "wo.hurt." + n is a prefix, not a key
    }
  }
  assert.ok(used.size >= 10, `the keys were found (${used.size})`);
  for (const key of used) {
    assert.ok(EN.has(key), `${key} missing in en`);
    assert.ok(TR.has(key), `${key} missing in tr`);
  }
});

/**
 * The siz check of tests/programme-view.test.cjs; "henüz" (yet) and "yalnız"
 * (only) end in -nüz / -nız without being a siz form, so they are taken out first.
 */
const usesSiz = (text) =>
  /\b(siz|sizin|size)\b|\p{L}(n[ıiuü]z)\b/iu.test(text.replace(/(^|[^\p{L}])(henüz|yalnız)(?!\p{L})/giu, "$1"));

test("wo.* copy: no em or en dashes, Turkish says 'sen', English says 'program'", () => {
  for (const siz of ["Hareketi yapınız.", "Size uygun", "Sizin için", "Devam ediniz"]) assert.equal(usesSiz(siz), true, siz);
  for (const sen of ["Henüz değil", "Yalnız bu set", "Devam et", "Hareketi yap."]) assert.equal(usesSiz(sen), false, sen);
  const keys = [...EN.keys()].filter((k) => k.startsWith("wo."));
  assert.ok(keys.length >= 50, `wo.* keys: ${keys.length}`);
  assert.deepEqual([...TR.keys()].filter((k) => k.startsWith("wo.") && !EN.has(k)), [], "wo.* keys only in tr");
  for (const key of keys) {
    assert.ok(TR.has(key), `${key} missing in tr`);
    for (const [lang, text] of [["en", EN.get(key)], ["tr", TR.get(key)]]) {
      assert.equal(text.includes("—"), false, `${lang} ${key} has an em dash: ${text}`);
      assert.equal(text.includes("–"), false, `${lang} ${key} has an en dash: ${text}`);
    }
    assert.equal(usesSiz(TR.get(key)), false, `tr ${key} uses "siz": ${TR.get(key)}`);
    assert.doesNotMatch(EN.get(key), /programme/i, `en ${key} says "programme": ${EN.get(key)}`);
  }
});

// ---------------------------------------------------------------------------
// The callers and the WhatsApp link

test("view-as-client keeps everything in memory: the dashboard passes the program id only to the client, the link page a hash", () => {
  const content = readSrc("app/dashboard/[programId]/programme-detail-content.tsx");
  assert.match(content, /workoutScope=\{readOnly \? null : program\.id\}/);
  const page = readSrc("app/p/[token]/page.tsx");
  assert.match(page, /workoutScope=\{workoutScopeForToken\(token\)\}/);
  assert.doesNotMatch(page, /workoutScope=\{token\}/);
});

test("WhatsApp: no number is guessed; the link is wa.me with the encoded text, only for 8-15 digits", () => {
  const { COACH_WHATSAPP, coachWhatsAppUrl } = require("../src/lib/brand.ts");
  assert.equal(COACH_WHATSAPP, "");
  assert.equal(coachWhatsAppUrl("x"), null, "no number set: no button");
  assert.equal(coachWhatsAppUrl("x", ""), null);
  const text = "Hi Alişan, Leg Curl hurts.";
  assert.equal(coachWhatsAppUrl(text, "905321234567"), "https://wa.me/905321234567?text=" + encodeURIComponent(text));
  assert.equal(coachWhatsAppUrl("x", "+90 532 123 45 67"), null);
  assert.equal(coachWhatsAppUrl("x", "12345"), null);
});

// ---------------------------------------------------------------------------
// Round 1c: the Up next countdown and the quick tick (C4, C5)

test("Up next: no document-wide holds; it pauses on an IntersectionObserver at 0.5 and visibilitychange", () => {
  const card = code(readSrc("components/workout/up-next-card.tsx"));
  for (const type of ["pointerdown", "wheel", "touchmove", "keydown", "scroll", "touchstart", "mousedown"]) {
    assert.doesNotMatch(card, new RegExp(String.raw`addEventListener\(\s*["'${"`"}]${type}["'${"`"}]`), `up-next-card listens to ${type}`);
  }
  assert.doesNotMatch(card, /SCROLL_KEYS|onHold/, "the old holds are gone");
  assert.match(card, /new IntersectionObserver\(/);
  assert.match(card, /const HALF = 0\.5;/);
  assert.match(card, /threshold: HALF/);
  assert.match(card, /addEventListener\("visibilitychange", sync\)/);
  // The hook: a paused card does not tick fast; no playing state any more.
  const hook = code(readSrc("components/workout/use-programme-workout.ts"));
  assert.match(hook, /up\.since === null/, "the fast clock skips a paused card");
  assert.doesNotMatch(hook, /\bplaying\b|\bplay:/, "the obsolete playing / play are gone");
  assert.match(hook, /const pauseUpNext = useCallback\(\(\) => step\(\{ type: "pauseUpNext", now: Date\.now\(\) \}\), \[step\]\);/, "a pause is not a tap");
  assert.match(hook, /const resumeUpNext = useCallback\(\(\) => step\(\{ type: "resumeUpNext", now: Date\.now\(\) \}\), \[step\]\);/, "a resume is not a tap");
});

test("the quick tick circle: workout rows pass it as RowShell's trailing slot, only on collapsed rows", () => {
  const rows = code(readSrc("components/workout/workout-rows.tsx"));
  assert.match(rows, /trailing=\{\s*open \? undefined : \(\s*<QuickTick /);
  assert.match(rows, /onPress=\{\(\) => workout\.quickTick\(i\)\}/);
  assert.match(rows, /onPlay=\{\(\) => workout\.open\(i\)\}/, "a thumbnail just opens its row");
  assert.match(rows, /onHowTo=\{hold\}/, "How to do it holds the card");
  const shell = code(readSrc("components/workout/workout-row.tsx"));
  assert.match(shell, /\{!trailing && \(\s*<ChevronDown/, "the circle replaces the chevron");
  assert.match(shell, /<\/button>\s*\) : \(\s*<div[^]*?\{head\}<\/div>\s*\)\}\s*\{trailing\}/, "a sibling of the head button, never inside it");
  // browse-rows' SingleRow uses WorkoutRowBody without onHowTo: it stays optional.
  assert.match(shell, /onHowTo\?: \(\) => void;/);
});
