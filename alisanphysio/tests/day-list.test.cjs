/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Round 1c (C1, C2): the programme view's day list and day screens, and the
// notes fold after the first read. The pure parts (lib/day-list), the
// notes-seen storage helpers with a fake localStorage, and the server render
// of ProgrammeView (React's renderToStaticMarkup, storage never read while
// rendering) for the list, a day screen, a one-day programme and the notes.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const h = React.createElement;
const L = require("../src/lib/day-list.ts");
const store = require("../src/components/workout/workout-storage.ts");
const ProgrammeView = require("../src/components/programme-view/programme-view.tsx").default;
const ProgrammeNotes = require("../src/components/programme-view/programme-notes.tsx").default;
const { DayCard } = require("../src/components/programme-view/day-cards.tsx");
const { t } = require("../src/lib/i18n.ts");

const SRC = path.join(__dirname, "../src");

const ex = (key, name, extra = {}) => ({
  key,
  name,
  dose: "3 × 8–12",
  sets: 3,
  reps: "8-12 reps",
  videoId: "abcdefghijk",
  externalUrl: null,
  instructions: null,
  ...extra,
});
const UPPER = { title: "Upper body", exercises: [ex("1-1", "Chest Press Machine"), ex("1-2", "Seated Cable Row")] };
const LOWER = { title: "Lower body", exercises: [ex("2-1", "Mini-Band Clamshell"), ex("2-2", "Leg Curl"), ex("2-3", "Hip Thrust")] };
const DAILY = { title: "Daily Physiotherapy Routine", exercises: [ex("3-1", "Daily Physiotherapy Routine", { sets: null, reps: null, dose: null })] };
const DAYS = [UPPER, LOWER, DAILY];
const LONG_NOTES =
  "I’ve prepared your program with a focus on strengthening, mobility, stability and overall movement control. " +
  "Complete the mobility and corrective exercises before your main workout. Pay close attention to technique and tempo. " +
  "Rest 60 to 90 seconds between sets, and stop any movement that hurts. Tell me how the first week felt.";

/** Render with a window whose localStorage throws: proves nothing reads storage while rendering. */
function render(element) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  let touched = 0;
  globalThis.window = {
    get localStorage() {
      touched++;
      throw new Error("storage read during render");
    },
  };
  try {
    const html = renderToStaticMarkup(element);
    assert.equal(touched, 0, "window.localStorage was read during render");
    return html;
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else delete globalThis.window;
  }
}
const HEADER = h("section", { key: "header", "data-twa-test-header": "" }, h("h1", null, "November 2026"));
const view = (props) =>
  render(h(ProgrammeView, { lang: "en", notes: null, days: DAYS, workoutScope: "prog-1", header: HEADER, ...props }));
/** The visible text of some markup (tags out, entities of the fixtures back). */
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
/** The markup of the first element carrying `attr`, up to its own closing tag (no nesting of the same tag inside). */
function elementWith(html, attr, tag) {
  const i = html.indexOf(attr);
  assert.ok(i >= 0, `${attr} rendered`);
  const start = html.lastIndexOf(`<${tag}`, i);
  return html.slice(start, html.indexOf(`</${tag}>`, i) + tag.length + 3);
}

// ---------------------------------------------------------------------------
// lib/day-list

test("?day=N: the 1-based day number; missing, malformed or out of range is the day list", () => {
  assert.equal(L.dayIndexOrList("1", 3), 0);
  assert.equal(L.dayIndexOrList("2", 3), 1);
  assert.equal(L.dayIndexOrList(["3", "1"], 3), 2);
  for (const bad of [undefined, null, "", "0", "-1", "abc", "2.5", "4", "99999", " 2", []]) {
    assert.equal(L.dayIndexOrList(bad, 3), null, JSON.stringify(bad));
  }
  assert.equal(L.dayIndexOrList("1", 0), null);
  // The screen: one day (or none) is always that day; 2+ days the asked one or the list.
  assert.equal(L.screenDay(1, null), 0);
  assert.equal(L.screenDay(1, 4), 0);
  assert.equal(L.screenDay(0, null), 0);
  assert.equal(L.screenDay(3, null), null);
  assert.equal(L.screenDay(3, undefined), null);
  assert.equal(L.screenDay(3, 2), 2);
  assert.equal(L.screenDay(3, 3), null, "a day that isn't there");
  assert.equal(L.screenDay(3, 1.5), null);
});

test("the address of a screen keeps every other parameter and the hash", () => {
  assert.equal(L.screenHref("https://x.test/p/tok", 1), "/p/tok?day=2");
  assert.equal(L.screenHref("https://x.test/p/tok?day=2", null), "/p/tok");
  assert.equal(L.screenHref("https://x.test/dashboard/abc?lang=tr&day=3#top", 0), "/dashboard/abc?lang=tr&day=1#top");
  assert.equal(L.screenHref("https://x.test/dashboard/abc?lang=tr&day=3", null), "/dashboard/abc?lang=tr");
  assert.equal(L.screenHref("https://x.test/a?day=1&day=2", 2), "/a?day=3", "one day param");
  // Only the day goes in the address (never the workout).
  const lib = fs.readFileSync(path.join(SRC, "lib/day-list.ts"), "utf8");
  for (const m of lib.matchAll(/searchParams\.(?:set|append|delete)\(\s*"(\w+)"/g)) assert.equal(m[1], "day");
});

test("a day card's status: nothing before storage was read, then running wins over the log, else Not done yet", () => {
  const entry = { dayNumber: 2, dayTitle: "Lower body", finishedAt: 1, minutes: 41, done: 3, total: 3, leftOut: [] };
  assert.deepEqual(L.dayCardStatus({ ready: false, running: true, fraction: 0.5, last: entry }), { kind: "unknown" });
  assert.deepEqual(L.dayCardStatus({ ready: true, running: true, fraction: 0.4, last: entry }), { kind: "running", fraction: 0.4 });
  assert.deepEqual(L.dayCardStatus({ ready: true, running: true, fraction: 7, last: null }), { kind: "running", fraction: 1 });
  assert.deepEqual(L.dayCardStatus({ ready: true, running: true, fraction: NaN, last: null }), { kind: "running", fraction: 0 });
  assert.deepEqual(L.dayCardStatus({ ready: true, running: false, fraction: 0, last: entry }), { kind: "last", entry });
  assert.deepEqual(L.dayCardStatus({ ready: true, running: false, fraction: 0, last: null }), { kind: "never" });
});

test("notes seen: twa-notes-seen:v1:<scope>, a short hash that changes with the text", () => {
  assert.equal(L.notesSeenKey("prog-1"), "twa-notes-seen:v1:prog-1");
  const a = L.notesHash(LONG_NOTES);
  assert.match(a, /^[0-9a-f]{8}$/);
  assert.equal(L.notesHash(LONG_NOTES), a, "stable");
  assert.equal(L.notesHash(`  ${LONG_NOTES.replace(/\. /g, ".\r\n")}\n`), L.notesHash(LONG_NOTES.replace(/\. /g, ".\n")), "line endings and outer whitespace do not count");
  assert.notEqual(L.notesHash(`${LONG_NOTES}!`), a, "edited notes: another hash");
  assert.notEqual(L.notesHash("Breathe."), L.notesHash("Breathe!"));
  assert.equal(L.notesHash(null), L.notesHash(""));
});

// ---------------------------------------------------------------------------
// The notes-seen storage helpers (components/workout/workout-storage)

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
      setItem: op("setItem", (k, v) => void data.set(String(k), String(v))),
      removeItem: op("removeItem", (k) => void data.delete(k)),
    },
  };
}
function withWindow(value, run) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  globalThis.window = value;
  try {
    return run();
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else delete globalThis.window;
  }
}

test("notes seen round trip per scope; a null or empty scope (view-as-client) never touches storage", () => {
  const fake = fakeStorage();
  let reads = 0;
  withWindow(
    {
      get localStorage() {
        reads++;
        return fake.storage;
      },
    },
    () => {
      for (const scope of [null, ""]) {
        store.writeNotesSeen(scope, "abcd1234");
        assert.equal(store.readNotesSeen(scope), null);
      }
      assert.equal(reads, 0, "window.localStorage was read for a null scope");
      assert.equal(store.readNotesSeen("prog-1"), null, "nothing seen yet");
      store.writeNotesSeen("prog-1", "abcd1234");
      assert.deepEqual([...fake.data.entries()], [["twa-notes-seen:v1:prog-1", "abcd1234"]]);
      assert.equal(store.readNotesSeen("prog-1"), "abcd1234");
      assert.equal(store.readNotesSeen("other"), null, "per scope");
    },
  );
});

test("notes seen: storage that throws, an accessor that throws or no window never make the helpers throw", () => {
  const broken = fakeStorage({ throws: true });
  withWindow({ localStorage: broken.storage }, () => {
    assert.doesNotThrow(() => store.writeNotesSeen("prog-1", "x"));
    assert.equal(store.readNotesSeen("prog-1"), null);
  });
  assert.deepEqual(broken.calls, ["setItem", "getItem"], "the throwing storage was really used");
  withWindow(
    {
      get localStorage() {
        throw new Error("SecurityError");
      },
    },
    () => {
      assert.doesNotThrow(() => store.writeNotesSeen("prog-1", "x"));
      assert.equal(store.readNotesSeen("prog-1"), null);
    },
  );
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  delete globalThis.window;
  try {
    assert.doesNotThrow(() => store.writeNotesSeen("prog-1", "x"));
    assert.equal(store.readNotesSeen("prog-1"), null);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
  }
});

// ---------------------------------------------------------------------------
// ProgrammeView on the server

test("2+ days and no ?day: the day list under the header, the notes and beforeDays; no day screen", () => {
  const before = h("div", { key: "review", "data-twa-test-before": "" }, "Monthly review");
  const html = view({ notes: LONG_NOTES, beforeDays: before });
  assert.match(html, /data-twa-screen="list"/);
  const order = ["data-twa-test-header", "data-twa-notes", "data-twa-test-before", "Which day today?", 'data-twa-day-card="1"'].map((s) => html.indexOf(s));
  assert.ok(order.every((i) => i >= 0), "everything rendered");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "header, notes, beforeDays, the heading, the cards");
  assert.match(html, /<section aria-labelledby="([^"]+)"[^>]*data-twa-day-list="true"><h2 id="\1" class="[^"]*">Which day today\?<\/h2>/);
  assert.equal((html.match(/data-twa-day-card=/g) || []).length, 3, "one card per day");
  // No day screen: no bar, no rows, no strip, no Other days.
  assert.doesNotMatch(html, /data-twa-day-bar|All days|<ol|data-twa-strip|data-twa-now|Other days|data-twa-other-days/);
  // Alişan's order.
  assert.ok(html.indexOf("Upper body") < html.indexOf("Lower body") && html.indexOf("Lower body") < html.indexOf("Daily Physiotherapy Routine"));
  // Turkish
  const tr = view({ lang: "tr" });
  assert.ok(tr.includes("Bugün hangi günü yapıyorsun?"));
  assert.ok(text(tr).includes("1. Gün Upper body"));
});

test("the cards: Day N, the title, ONE reserved status line (empty until storage was read), no exercise counts", () => {
  const html = view({});
  const card = elementWith(html, 'data-twa-day-card="2"', "button");
  assert.match(card, /^<button type="button" class="[^"]*min-h-\[88px\][^"]*border-border"/);
  assert.equal(text(card), "Day 2 Lower body", "the label and the title, nothing else yet");
  assert.match(card, /<span class="flex h-5 [^"]*" data-twa-day-status="unknown"><\/span>/, "the line is reserved (h-5) and empty");
  assert.doesNotMatch(html, /Not done yet|In progress|Last done/, "the log is read after mount only");
  assert.match(card, /aria-hidden="true"[^>]*class="lucide lucide-chevron-right|class="lucide lucide-chevron-right[^"]*"[^>]*aria-hidden="true"/, "the chevron is decoration");
  // No counts or totals, in either language.
  for (const lang of ["en", "tr"]) {
    const list = text(elementWith(view({ lang }), "data-twa-day-list", "section"));
    assert.doesNotMatch(list, /\d+\s*(exercises?|egzersiz|hareket)|exercise|egzersiz/i, `${lang}: ${list}`);
  }
  // An untitled day is already "Day N": no second label above it.
  const untitled = view({ days: [UPPER, { ...LOWER, title: "Day 2" }] });
  assert.equal(text(elementWith(untitled, 'data-twa-day-card="2"', "button")), "Day 2");
});

test("the status lines once storage was read: Last done, In progress with a thin bar and the accent border, Not done yet", () => {
  const now = new Date(2026, 10, 28, 18, 0).getTime();
  const entry = { dayNumber: 1, dayTitle: "Upper body", finishedAt: new Date(2026, 10, 28, 7, 0).getTime(), minutes: 41, done: 2, total: 2, leftOut: [] };
  const card = (lang, status, compact) => render(h(DayCard, { lang, index: 0, title: "Upper body", status, now, compact, onOpen() {} }));

  const last = card("en", { kind: "last", entry });
  assert.equal(text(last), "Day 1 Upper body Last done today · 41 min");
  assert.match(last, /data-twa-day-status="last"/);
  assert.ok(text(card("tr", { kind: "last", entry })).endsWith("Son yapılış: bugün · 41 dk"));

  const running = card("en", { kind: "running", fraction: 0.4 });
  assert.equal(text(running), "Day 1 Upper body In progress");
  assert.match(running, /^<button [^>]*class="[^"]*border-brand"/, "the accent border");
  assert.match(running, /style="width:40%"/, "the strip's fraction");
  assert.ok(text(card("tr", { kind: "running", fraction: 0 })).endsWith("Devam ediyor"));

  const never = card("en", { kind: "never" });
  assert.equal(text(never), "Day 1 Upper body Not done yet");
  assert.match(never, /border-border"/);
  assert.ok(text(card("tr", { kind: "never" })).endsWith("Henüz yapılmadı"));

  assert.match(card("en", { kind: "never" }, true), /min-h-\[76px\]/, "the compact Other days card");
  // Every status keeps the same one-line box.
  for (const html of [last, running, never]) assert.match(html, /<span class="flex h-5 min-w-0 items-center/);
});

test("?day=2: the day screen with the bar, the heading as the screen's h1, the rows and Other days; no list, notes or header", () => {
  const initialDay = L.dayIndexOrList("2", DAYS.length);
  assert.equal(initialDay, 1);
  const html = view({ notes: LONG_NOTES, initialDay, beforeDays: h("div", { key: "r", "data-twa-test-before": "" }, "Monthly review") });
  assert.match(html, /data-twa-screen="day"/);
  assert.doesNotMatch(html, /Which day today\?|data-twa-day-list|data-twa-notes|data-twa-test-header|data-twa-test-before|November 2026/);
  // The bar: All days (a real 44 px button) and the day title, hidden until the heading scrolls away.
  const bar = elementWith(html, "data-twa-day-bar", "nav");
  assert.match(bar, /^<nav aria-label="Training days" class="sticky top-0 z-20 [^"]*bg-background/);
  assert.match(bar, /<button type="button" class="[^"]*min-h-11[^"]*">.*All days<\/button>/);
  assert.match(bar, /<span aria-hidden="true" class="[^"]*opacity-0" data-twa-bar-title="hidden">/, "no duplicate title at the top");
  // The heading (focus lands here when a day opens), the status block and the rows.
  assert.match(html, /<h1 id="[^"]+" tabindex="-1" class="[^"]*font-display[^"]*">Lower body<\/h1>/);
  assert.ok(html.indexOf("data-twa-day-bar") < html.indexOf("Lower body</h1>"));
  assert.ok(html.includes("Training now?"));
  for (const name of ["Mini-Band Clamshell", "Leg Curl", "Hip Thrust"]) assert.ok(html.includes(name), name);
  assert.doesNotMatch(html, /Chest Press Machine/, "only this day's rows");
  // Other days: the other two, compact, in order, after the rows.
  const other = elementWith(html, "data-twa-other-days", "section");
  assert.ok(html.indexOf("</ol>") < html.indexOf("data-twa-other-days"), "at the end of the day screen");
  assert.match(other, /<h2 id="[^"]+"[^>]*>Other days<\/h2>/);
  assert.deepEqual([...other.matchAll(/data-twa-day-card="(\d)"/g)].map((m) => m[1]), ["1", "3"]);
  assert.equal((other.match(/min-h-\[76px\]/g) || []).length, 2);
  assert.ok(text(other).includes("Day 1 Upper body") && text(other).includes("Day 3 Daily Physiotherapy Routine"));
  // Turkish
  const tr = view({ lang: "tr", initialDay });
  assert.ok(tr.includes("Tüm günler") && tr.includes("Diğer günler"));
  // Without the page header (another caller): the heading stays an h2.
  assert.match(view({ header: undefined, initialDay }), />Lower body<\/h2>/);
  // A day that isn't there: the list.
  assert.match(view({ initialDay: L.dayIndexOrList("9", DAYS.length) }), /data-twa-screen="list"/);
});

test("a programme with ONE day keeps today's layout: header, notes, the day; no list, no bar, no Other days", () => {
  const html = view({ days: [LOWER], notes: LONG_NOTES, initialDay: null });
  const order = ["data-twa-test-header", "data-twa-notes", "Lower body</h2>", "Training now?", "Mini-Band Clamshell"].map((s) => html.indexOf(s));
  assert.ok(order.every((i) => i >= 0), "everything rendered");
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.doesNotMatch(html, /Which day today\?|data-twa-day-card|data-twa-day-bar|All days|Other days|Day 1/);
  // ?day is ignored on a one-day programme.
  assert.equal(view({ days: [LOWER], notes: LONG_NOTES, initialDay: 4 }), html);
  // View-as-client (scope null) renders the same markup.
  assert.equal(view({ days: [LOWER], notes: LONG_NOTES, workoutScope: null }), html);
});

test("first visit: Alişan's notes in full (no 320-character fold, no Read more)", () => {
  const html = view({ notes: LONG_NOTES });
  assert.ok(LONG_NOTES.length > 320);
  const notes = elementWith(html, "data-twa-notes", "section");
  assert.match(notes, /data-twa-notes="full"/);
  assert.ok(text(notes).includes("Tell me how the first week felt."), "the whole text");
  assert.doesNotMatch(notes, /Read more|aria-expanded|max-h-|truncate/);
  assert.doesNotMatch(view({ notes: "  " }), /data-twa-notes/, "empty notes: no box");
});

test("seen notes: one line with an ellipsis and Read more (aria-expanded); short notes never fold", () => {
  const folded = render(h(ProgrammeNotes, { lang: "en", notes: `${LONG_NOTES}\n\n- Breathe out on the effort`, foldable: true }));
  assert.match(folded, /data-twa-notes="folded"/);
  assert.match(folded, /<p class="truncate [^"]*">I’ve prepared your program/, "one line (ellipsis)");
  assert.ok(folded.includes("Tell me how the first week felt. • Breathe out on the effort"), "the plain text on one line");
  const button = folded.slice(folded.indexOf("<button"), folded.indexOf("</button>") + 9);
  assert.match(button, /aria-expanded="false" aria-controls="[^"]+"/);
  assert.match(button, /min-h-11/);
  assert.ok(button.endsWith(">Read more</button>"));
  const tr = render(h(ProgrammeNotes, { lang: "tr", notes: LONG_NOTES, foldable: true }));
  assert.ok(tr.includes(">Devamını oku</button>"));
  const short = render(h(ProgrammeNotes, { lang: "en", notes: "Breathe out on the effort.", foldable: true }));
  assert.match(short, /data-twa-notes="full"/);
  assert.doesNotMatch(short, /<button/);
  // Not seen: in full.
  assert.match(render(h(ProgrammeNotes, { lang: "en", notes: LONG_NOTES, foldable: false })), /data-twa-notes="full"/);
});

test("the view's wiring: notes seen per scope from the storage helper, marked when a day opens from the list", () => {
  const src = fs.readFileSync(path.join(SRC, "components/programme-view/programme-view.tsx"), "utf8");
  assert.match(src, /import \{ readNotesSeen, writeNotesSeen \} from "@\/components\/workout\/workout-storage"/);
  assert.match(src, /workout\.ready \? readNotesSeen\(scope\) : null/, "read after mount, with the workout's storage read");
  assert.match(src, /function openFromList\(index: number\) \{[\s\S]*?markNotesSeen\(\);[\s\S]*?writeUrl\(index, "push"\)/);
  assert.doesNotMatch(src.slice(src.indexOf("function switchDay"), src.indexOf("function toList")), /markNotesSeen/, "switching days from a ?day link does not count");
  assert.match(src, /<ProgrammeNotes notes=\{notes\} lang=\{lang\} foldable=\{notesFoldable\} \/>/);
});

test("copy: the day list keys exist in EN and TR, no dashes, Turkish says 'sen', English says 'program'", () => {
  const keys = ["view.allDays", "view.whichDay", "view.otherDays", "view.inProgress", "view.notDoneYet"];
  assert.deepEqual(keys.map((k) => t("en", k)), ["All days", "Which day today?", "Other days", "In progress", "Not done yet"]);
  assert.deepEqual(keys.map((k) => t("tr", k)), ["Tüm günler", "Bugün hangi günü yapıyorsun?", "Diğer günler", "Devam ediyor", "Henüz yapılmadı"]);
  for (const key of keys) {
    for (const lang of ["en", "tr"]) assert.doesNotMatch(t(lang, key), /[—–]/, `${lang} ${key}`);
    // "henüz" (yet) ends in -nüz without being a siz form.
    const tr = t("tr", key).replace(/(^|[^\p{L}])(henüz|yalnız)(?!\p{L})/giu, "$1");
    assert.doesNotMatch(tr, /\b(siz|sizin|size)\b|\p{L}(n[ıiuü]z)\b/iu, key);
  }
});
