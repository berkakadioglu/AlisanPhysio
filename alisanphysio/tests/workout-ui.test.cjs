/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Cheap static guards on EVERY file of the client's program view and workout
// deck (whatever files end up there), the storage helper with a fake
// localStorage, the i18n copy and the WhatsApp link. The logic itself is
// tested in tests/workout.test.cjs, the wording and the deck's rules in
// tests/deck.test.cjs, the wake lock in tests/wake-lock.test.cjs.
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
const WORKOUT_DIRS = ["components/workout", "components/programme-view", "components/deck"];
const workoutFiles = () => {
  const files = WORKOUT_DIRS.flatMap(filesIn);
  for (const name of ["components/sheet.tsx", "components/week-dots.tsx"]) files.push({ name, src: readSrc(name) });
  assert.ok(files.some((f) => f.name === "components/workout/workout-storage.ts"), "the directories were scanned");
  return files;
};
/** The source without comments (the guards look at code, not at the docs). */
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

// ---------------------------------------------------------------------------
// Storage: one helper, keys from lib/workout only

test("the old list's workout mode is gone", () => {
  for (const name of [
    "day-status.tsx",
    "hurt-panel.tsx",
    "ring-timer.tsx",
    "thumb.tsx",
    "tick-buttons.tsx",
    "up-next-card.tsx",
    "use-programme-workout.ts",
    "workout-row.tsx",
    "workout-strip.tsx",
  ]) {
    assert.equal(fs.existsSync(path.join(SRC, "components/workout", name)), false, `components/workout/${name} still exists`);
  }
});

test("localStorage is touched only in components/workout/workout-storage.ts", () => {
  const touching = workoutFiles()
    .filter((f) => /localStorage/.test(code(f.src)))
    .map((f) => f.name);
  assert.deepEqual(touching, ["components/workout/workout-storage.ts"]);
  for (const rel of ["app/p/[token]/page.tsx", "app/dashboard/[programId]/page.tsx", "lib/program-home-data.ts"]) {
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
  assert.match(lib, /`twa-workout:v\$\{version\}:\$\{scope\}:\$\{dayNumber\}`/);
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
/** One set of the first exercise ticked: a running session. */
const running = () => W.workoutStep(W.newSession(ASKS), { type: "tick", position: 0, now: T0 + 60_000 }, ASKS);
const entry = (id, meta, at) => W.finishEntry(running(), ASKS, { id, ...meta }, at);

/** Every helper call, for one scope. */
function everyCall(scope) {
  const session = running();
  return [
    store.readStoredWorkouts(scope),
    store.writeStoredWorkout(scope, 2, W.serializeSession(session, FP)),
    store.removeStoredWorkout(scope, 2),
    store.readWorkoutLog(scope),
    store.writeWorkoutLog(scope, [entry("a", DAY, T0 + 120_000)]),
    store.removeLegacyWorkouts(scope),
  ];
}

test("a null or empty scope (no program) never touches storage, in all six helpers", () => {
  const fake = fakeStorage();
  fake.data.set("twa-workout:v1:prog-1:1", "{}");
  withStorage(fake.storage, (reads) => {
    for (const scope of [null, ""]) {
      const [stored, written, , log] = everyCall(scope);
      assert.deepEqual(stored, []);
      assert.equal(written, false, "kept in memory instead");
      assert.deepEqual(log, []);
    }
    assert.equal(reads(), 0, "window.localStorage was read");
  });
  assert.deepEqual(fake.calls, []);
  assert.deepEqual([...fake.data.keys()], ["twa-workout:v1:prog-1:1"], "removeLegacyWorkouts(null) removed nothing");
});

test("a session round trip under the lib key", () => {
  const fake = fakeStorage();
  withStorage(fake.storage, () => {
    const session = running();
    assert.equal(session.ticks[0], 1, "one set ticked");
    const raw = W.serializeSession(session, FP);
    assert.equal(store.writeStoredWorkout("prog-1", 2, raw), true);
    const key = W.workoutStorageKey("prog-1", 2);
    assert.equal(key, "twa-workout:v3:prog-1:2");
    assert.deepEqual([...fake.data.keys()], [key]);
    assert.equal(JSON.parse(fake.data.get(key)).v, 3);
    assert.deepEqual(store.readStoredWorkouts("prog-1"), [{ dayNumber: 2, raw }]);
    assert.deepEqual(W.parseStoredSession(raw, FP, ASKS), session);
    assert.deepEqual(store.readStoredWorkouts("other"), [], "another program");
    assert.deepEqual(store.readStoredWorkouts("prog"), [], "not by the beginning of its id");
    store.writeStoredWorkout("prog-1", 11, raw);
    fake.data.set("twa-workout:v3:prog-1:x", raw);
    assert.deepEqual(store.readStoredWorkouts("prog-1").map((s) => s.dayNumber), [2, 11]);
    store.removeStoredWorkout("prog-1", 11);
    fake.data.delete("twa-workout:v3:prog-1:x");

    store.removeStoredWorkout("prog-1", 2);
    assert.equal(fake.data.size, 0);
    assert.deepEqual(store.readStoredWorkouts("prog-1"), []);
  });
});

test("a workout the old list left running is found, and moves to the new key with the next save", () => {
  const fake = fakeStorage();
  withStorage(fake.storage, () => {
    const old = W.workoutStorageKey("prog-1", 2, 2);
    fake.data.set(old, JSON.stringify({ v: 2, fp: FP, startedAt: T0, lastTickAt: T0, ticks: [2, 0], hidden: [false, false], open: 0, finishedAt: null }));
    const [stored] = store.readStoredWorkouts("prog-1");
    const session = W.parseStoredSession(stored.raw, FP, ASKS);
    assert.deepEqual([stored.dayNumber, session.ticks], [2, [2, 0]]);
    assert.deepEqual([...fake.data.keys()], [old], "reading changes nothing");
    store.writeStoredWorkout("prog-1", 2, W.serializeSession(session, FP));
    assert.deepEqual([...fake.data.keys()], [W.workoutStorageKey("prog-1", 2)]);
    fake.data.set(old, "x");
    assert.deepEqual(store.readStoredWorkouts("prog-1").map((s) => JSON.parse(s.raw).v), [3], "the new one counts");
    store.removeStoredWorkout("prog-1", 2);
    assert.equal(fake.data.size, 0, "Finish forgets both");
  });
});

test("the phone is the truth: no page writes its own state back when it goes, and every page looks again when it returns", () => {
  const hook = code(workoutFiles().find(({ name }) => name === "components/workout/use-day-workouts.ts").src);
  assert.doesNotMatch(hook, /pagehide|"hidden"/);
  for (const event of ["visibilitychange", "pageshow", "storage"]) assert.match(hook, new RegExp(`addEventListener\\("${event}"`), event);
  // When it goes, only what the phone holds already is sent, and nothing is written.
  const outbox = code(workoutFiles().find(({ name }) => name === "components/workout/outbox.ts").src);
  const last = /async function sendLast\([\s\S]*?\n\}/.exec(outbox)[0];
  assert.doesNotMatch(last, /\bkeep\(|\brecord\(|write/);
  assert.match(code(workoutFiles().find(({ name }) => name === "components/workout/use-account-side.ts").src), /const read = \(\) => readStoredWorkouts\(program\);\s*const release = holdFor\(program, read\);/);
  assert.equal(store.isWorkoutKey(W.workoutStorageKey("prog-1", 2), ["other", "prog-1"]), true);
  assert.equal(store.isWorkoutKey(W.workoutLogKey("prog-1"), ["prog-1"]), true);
  assert.equal(store.isWorkoutKey(null, []), true, "everything was cleared");
  assert.equal(store.isWorkoutKey("theme", ["prog-1"]), false);
});

test("the workout log round trip under its key, newest first", () => {
  const fake = fakeStorage();
  withStorage(fake.storage, () => {
    assert.deepEqual(store.readWorkoutLog("prog-1"), [], "no log yet");
    const first = entry("a", DAY, T0 + 120_000);
    assert.ok(first, "a finished entry");
    const log1 = W.addLogEntry(store.readWorkoutLog("prog-1"), first);
    store.writeWorkoutLog("prog-1", log1);
    const key = W.workoutLogKey("prog-1");
    assert.equal(key, "twa-workout-log:v1:prog-1");
    assert.deepEqual([...fake.data.keys()], [key]);
    assert.deepEqual(store.readWorkoutLog("prog-1"), log1);

    const second = entry("b", { dayNumber: 3, dayTitle: "Mobility" }, T0 + 86_400_000);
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
    assert.deepEqual([results[0], results[1]], [[], false]);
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
      assert.deepEqual([results[0], results[1]], [[], false]);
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
// The address holds the open day only

test("only the open day is in the address: no ?workout, and history is written in ONE file", () => {
  for (const { name, src } of workoutFiles()) {
    const c = code(src);
    assert.doesNotMatch(c, /["'`?]workout["'`=]/, `${name}: a workout parameter`);
    if (name === "components/programme-view/use-open-day.ts") continue;
    assert.doesNotMatch(c, /history\.(push|replace)State|history\.back/, `${name}: writes history`);
    assert.doesNotMatch(c, /["'`]popstate["'`]|onpopstate/, `${name}: popstate`);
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

test("every key these files use exists in en and tr", () => {
  const used = new Set();
  for (const { src } of workoutFiles()) {
    assert.doesNotMatch(code(src), /["']wo\./, "the old list's keys are gone");
    for (const m of code(src).matchAll(/["']((?:deck|days|week|time|view|prog)\.[\w.]+)["']/g)) {
      used.add(m[1]);
    }
  }
  assert.ok(used.size >= 50, `the keys were found (${used.size})`);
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

test("the deck's copy: no em or en dashes, Turkish says 'sen', English says 'program'", () => {
  for (const siz of ["Hareketi yapınız.", "Size uygun", "Sizin için", "Devam ediniz"]) assert.equal(usesSiz(siz), true, siz);
  for (const sen of ["Henüz değil", "Yalnız bu set", "Devam et", "Hareketi yap."]) assert.equal(usesSiz(sen), false, sen);
  const ours = (k) => /^(deck|days|week|time|sheet)\./.test(k);
  const keys = [...EN.keys()].filter(ours);
  assert.ok(keys.length >= 50, `keys: ${keys.length}`);
  assert.deepEqual([...TR.keys()].filter((k) => ours(k) && !EN.has(k)), [], "keys only in tr");
  assert.deepEqual([...EN.keys()].filter((k) => k.startsWith("wo.")), [], "the old list's copy is gone");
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

test("view-as-client remembers its workout in a place of its own, and nothing of it is recorded; the link page passes a hash", () => {
  const home = readSrc("components/client-home/client-home.tsx");
  assert.match(home, /const programId = program\?\.id \?\? null;/);
  assert.match(home, /workoutScope: readOnly \? programId && previewScope\(programId\) : programId,\s*preview: readOnly,/);
  assert.match(home, /const recorder = readOnly \|\| client\.staff \? null : client\.id;/, "nothing of staff, or from the preview, is sent");
  assert.match(home, /const copies = recorder && records\.ready && onAccount\.ready \? onAccount\.copies : null;/, "nor is anything of theirs read from the account");
  assert.match(readSrc("lib/program-home-data.ts"), /readOnly \? \{ ready: false, copies: \[\] \} : loadRunning\(supabase, clientId\)/);
  const hook = code(readSrc("components/workout/use-day-workouts.ts"));
  // The log, the records and "Last done": each of them only where it is not the preview.
  assert.equal(hook.match(/writeWorkoutLog\(/g).length, 2);
  assert.match(hook, /if \(!preview\) \{\s*for \(const entry of closed\) log = addLogEntry\(log, entry\);\s*if \(closed\.length\) writeWorkoutLog/);
  assert.match(hook, /if \(entry && !preview\) \{\s*writeWorkoutLog\(scope, log\);\s*onRecordRef/);
  assert.match(hook, /const log = entry && !preview \?/);
  assert.match(hook, /if \(!preview\) for \(const entry of closed\) onRecordRef/);
  // Its key never reads as one of the client's, on a device where both were used.
  const [mine, theirs] = [W.workoutStorageKey(W.previewScope("prog-1"), 2), W.workoutStorageKey("prog-1", 2)];
  assert.equal(mine, "twa-workout:v3:preview-prog-1:2");
  assert.equal(store.isWorkoutKey(mine, ["prog-1"]), false);
  assert.equal(store.isWorkoutKey(theirs, [W.previewScope("prog-1")]), false);
  const fake = fakeStorage();
  withStorage(fake.storage, () => {
    const raw = W.serializeSession(running(), FP);
    store.writeStoredWorkout(W.previewScope("prog-1"), 2, raw);
    assert.deepEqual(store.readStoredWorkouts("prog-1"), []);
    assert.deepEqual(store.readStoredWorkouts(W.previewScope("prog-1")), [{ dayNumber: 2, raw }], "a reload brings it back");
    store.removeStoredWorkout(W.previewScope("prog-1"), 2);
    assert.equal(fake.data.size, 0, "finishing leaves nothing behind");
  });
  const page = readSrc("app/p/[token]/page.tsx");
  assert.match(page, /workoutScope=\{workoutScopeForToken\(token\)\}/);
  assert.doesNotMatch(page, /workoutScope=\{token\}/);
});

test("WhatsApp: no number is guessed; the link is wa.me with the encoded text, only for 8-15 digits", () => {
  const { COACH_WHATSAPP, coachWhatsAppUrl } = require("../src/lib/brand.ts");
  assert.match(COACH_WHATSAPP, /^\d{8,15}$/);
  assert.equal(coachWhatsAppUrl("x"), `https://wa.me/${COACH_WHATSAPP}?text=x`);
  assert.equal(coachWhatsAppUrl("x", ""), null);
  const text = "Hi Alişan, Leg Curl hurts.";
  assert.equal(coachWhatsAppUrl(text, "905321234567"), "https://wa.me/905321234567?text=" + encodeURIComponent(text));
  assert.equal(coachWhatsAppUrl("x", "+90 532 123 45 67"), null);
  assert.equal(coachWhatsAppUrl("x", "12345"), null);
});
