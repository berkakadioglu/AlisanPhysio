/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// What the client reads in the workout deck and on the day cards: the dose,
// the set button, the names on Finish, "Last done", the week. And the rules
// the deck keeps: one player, nothing drawn over it, calm motion.
require("./load-ts.cjs");
// CSS modules: every class is its own name.
require.extensions[".css"] = (module) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, name) => String(name) }) };
};
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const React = require("react");
const { renderToString } = require("react-dom/server");

const SRC = path.join(__dirname, "../src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8").replace(/\r\n/g, "\n");
const W = require("../src/lib/workout.ts");
const { doseStats, doseLine, formatClock, setButtonText, nameList } = require("../src/components/workout/workout-text.ts");
const Week = require("../src/lib/week.ts");
const { viewDays, dayPicture } = require("../src/lib/programme-view.ts");

const T0 = 1_700_000_000_000;
const V = "dQw4w9WgXcQ";
const askOf = (sets, reps, instructions = null) => W.exerciseAsk({ name: "x", sets, reps, instructions });
const stats = (lang, ...dose) => doseStats(lang, askOf(...dose)).map((s) => `${s.value} ${s.label}`.trim()).join(" | ");

test("the dose in large numbers, EN and TR", () => {
  assert.equal(stats("en", 3, "8-12 reps each side"), "3 sets | 8–12 reps | Each side");
  assert.equal(stats("tr", 3, "8-12 reps each side"), "3 set | 8–12 tekrar | Her taraf");
  assert.equal(stats("en", 1, "10"), "1 set | 10 reps");
  assert.equal(stats("en", null, "30-45 sec each side"), "30–45 sec | Each side");
  assert.equal(stats("en", 2, "20 sec"), "2 sets | 20 sec");
  assert.equal(stats("en", 1, "8 reps, hold 3-5 sec"), "1 set | 8 reps | 3–5 sec hold");
  assert.equal(stats("en", null, null), "Your own pace");
  assert.equal(stats("tr", null, null), "Kendi temponda");
  assert.equal(stats("en", 4, null), "4 sets");
  assert.equal(stats("en", null, null, "Sets x Reps: 2 x 15"), "2 sets | 15 reps", "stated only in the text");
  const own = doseStats("en", askOf(null, "Follow the video"));
  assert.deepEqual(own, [{ value: "Follow the video", label: "", text: true }]);
});

test("the dose on one line, for the list of all exercises", () => {
  const line = (lang, ...dose) => doseLine(lang, askOf(...dose));
  assert.equal(line("en", 3, "8-12 reps each side"), "3 × 8–12 reps each side");
  assert.equal(line("tr", 3, "8-12 reps each side"), "3 × 8–12 tekrar her taraf");
  assert.equal(line("en", null, "30-45 sec each side"), "30–45 sec each side");
  assert.equal(line("en", 2, "20 sec"), "2 × 20 sec");
  assert.equal(line("en", 1, "8 reps, hold 3-5 sec"), "1 × 8 reps, 3–5 sec hold");
  assert.equal(line("en", 4, null), "4 sets");
  assert.equal(line("en", null, null), "At your own pace");
  assert.equal(line("en", null, "Follow the video"), "Follow the video");
});

test("the clock: m:ss, h:mm:ss from an hour on; a countdown never shows 0:00 before it is over", () => {
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(59_999), "0:59");
  assert.equal(formatClock(754_000), "12:34");
  assert.equal(formatClock(3_661_000), "1:01:01");
  assert.equal(formatClock(-5), "0:00");
  assert.equal(formatClock(200, true), "0:01");
  assert.equal(formatClock(20_000, true), "0:20");
});

test("the set button says the set, the side, the 5 seconds and the time", () => {
  const asks = [askOf(3, "10"), askOf(1, "10"), askOf(1, "20 sec each side"), askOf(2, "20 sec each side")];
  let s = W.newSession(asks);
  const say = (i, now = T0, lang = "en") => {
    const b = setButtonText(lang, s, asks, i, now);
    return [b.icon, b.pre, b.value].join("|");
  };
  const act = (action) => (s = W.workoutStep(s, action, asks));
  assert.equal(say(0), "check|Set|1");
  assert.equal(setButtonText("en", s, asks, 0, T0).aria, "Set 1 of 3, mark as done");
  act({ type: "tick", position: 0, now: T0 });
  assert.equal(say(0), "check|Set|2");
  assert.equal(say(1), "check||Mark as done");
  assert.equal(say(1, T0, "tr"), "check||Yaptım");
  assert.equal(say(2), "play|Left side|20 sec");
  act({ type: "timer", position: 2, now: T0 });
  assert.equal(say(2, T0 + 100), "|Left side in|5");
  assert.equal(say(2, T0 + 4100), "|Left side in|1");
  assert.equal(say(2, T0 + 100, "tr"), "|Sol taraf başlıyor|5");
  act({ type: "clock", now: T0 + 5000 });
  assert.equal(say(2, T0 + 5000), "pause|Left side|0:20");
  act({ type: "timer", position: 2, now: T0 + 10_000 });
  assert.equal(say(2, T0 + 60_000), "play|Paused|0:15");
  act({ type: "tick", position: 2, now: T0 + 60_000 });
  assert.equal(say(2), "play|Right side|20 sec");
  assert.equal(say(3), "play|Set 1, left side|20 sec");
});

test("three names, then 'and more'", () => {
  assert.equal(nameList("en", ["A", "B"]), "A, B");
  assert.equal(nameList("en", ["A", "B", "C"]), "A, B, C");
  assert.equal(nameList("en", ["A", "B", "C", "D"]), "A, B, C and more");
  assert.equal(nameList("tr", ["A", "B", "C", "D"]), "A, B, C ve diğerleri");
});

// ---------------------------------------------------------------------------
// The week and "last done"

test("the week runs from Monday to Sunday, across months and years", () => {
  assert.deepEqual(Week.weekOf("2026-12-02"), ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  assert.equal(Week.weekOf("2026-11-30")[0], "2026-11-30", "a Monday starts its own week");
  assert.equal(Week.weekOf("2027-01-03")[0], "2026-12-28", "a Sunday ends it");
  assert.equal(Week.daysBetween("2026-10-24", "2026-10-26"), 2, "the night the clocks change is one day");
  assert.equal(Week.addDays("2028-02-28", 2), "2028-03-01");
  assert.equal(Week.weekdayName("tr", "2026-12-02"), "Çarşamba");
  const d = new Date(2026, 11, 2, 23, 59);
  assert.equal(Week.localDay(d.getTime()), "2026-12-02", "the device's own day");
});

test("the training week: a dot per day, two workouts on one day count twice, other weeks not at all", () => {
  const { dots, workouts } = Week.trainingWeek("en", ["2026-11-30", "2026-12-02", "2026-12-02", "2026-11-29", "2026-12-07"], "2026-12-02");
  assert.equal(workouts, 3);
  assert.equal(dots.map((d) => d.letter).join(""), "MTWTFSS");
  assert.deepEqual(dots.filter((d) => d.trained).map((d) => d.name), ["Monday", "Wednesday"]);
  assert.deepEqual(dots.filter((d) => d.today).map((d) => d.day), ["2026-12-02"]);
  assert.equal(Week.trainingWeek("tr", [], "2026-12-02").dots.map((d) => d.letter).join(""), "PSÇPCCP");
});

test("last done: today, yesterday, the weekday within the week, then the date; with the time when it is known", () => {
  const say = (lang, day, seconds) => Week.lastDoneText(lang, day && { day, seconds }, "2026-12-02");
  assert.equal(say("en", null), "Not done yet");
  assert.equal(say("en", "2026-12-02", 47 * 60), "Done today, 47 min");
  assert.equal(say("en", "2026-12-02", null), "Done today");
  assert.equal(say("en", "2026-12-01", 46 * 60), "Last done yesterday, 46 min");
  assert.equal(say("en", "2026-11-26", 65 * 60), "Last done Thursday, 1 h 5 min");
  assert.equal(say("en", "2026-11-25", null), "Last done 25 November");
  assert.equal(say("tr", "2026-11-26", 46 * 60), "Son yapılış: Perşembe, 46 dk");
  assert.equal(say("tr", "2026-11-25", 120 * 60), "Son yapılış: 25 Kasım, 2 sa");
  assert.equal(Week.durationText("en", 4), "1 min", "never 0 min");
});

// ---------------------------------------------------------------------------
// The days

const raw = (name, media_url, more = {}) => ({ name, sets: 3, reps: "10", instructions: null, media_url, library_video_url: null, ...more });

test("a day's picture: the first landscape video, never a vertical one; none = the plain tile", () => {
  const [day, vertical, bare] = viewDays(
    [
      { title: "A", exercises: [raw("a", `https://youtube.com/shorts/${V}`), raw("b", null), raw("c", "https://youtu.be/AAAAAAAAAAA")] },
      { title: " ", exercises: [raw("a", `https://youtube.com/shorts/${V}`)] },
      { title: null, exercises: [raw("a", null, { library_id: "lib-1" })] },
    ],
    "tr",
  );
  assert.equal(dayPicture(day), "AAAAAAAAAAA");
  assert.equal(day.exercises[0].vertical, true);
  assert.equal(dayPicture(vertical), null);
  assert.equal(vertical.title, "2. Gün");
  assert.equal(dayPicture(bare), null);
  assert.equal(bare.exercises[0].libraryId, "lib-1");
});

test("the day cards: a button per day with its status; no exercise counts; quiet until the records are read", () => {
  const DayCards = require("../src/components/programme-view/day-cards.tsx").default;
  const days = viewDays([{ title: "Upper body", exercises: [raw("a", `https://youtu.be/${V}`), raw("b", null)] }, { title: "Lower body", exercises: [raw("c", null)] }, { title: "Mobility", exercises: [raw("d", null)] }], "en");
  const html = (states) => renderToString(React.createElement(DayCards, { lang: "en", days, states, today: "2026-12-02", onOpen() {} }));
  const states = [{ running: false, last: { day: "2026-12-02", seconds: 2820 } }, { running: true, last: null }, { running: false, last: null }];
  const out = html(states);
  assert.equal(out.match(/<button/g).length, 3);
  assert.match(out, /Done today, 47 min/);
  assert.match(out, /In progress, tap to continue/);
  assert.match(out, /Not done yet/);
  assert.match(out, new RegExp(`i\\.ytimg\\.com/vi/${V}/`));
  assert.doesNotMatch(out, /\b\d+ exercises?\b/i);
  assert.doesNotMatch(html(null), /Not done yet|Done today/);
});

// ---------------------------------------------------------------------------
// The deck's own rules

test("ONE player for the whole visit, muted, asked for nothing but the origin; the page offers YouTube when it can't play", () => {
  const player = read("components/deck/deck-player.tsx");
  assert.equal(player.match(/<iframe/g).length, 1);
  assert.match(player, /youtubeDeckUrl\(/);
  assert.match(player, /referrerPolicy="strict-origin-when-cross-origin"/);
  assert.doesNotMatch(player, /<script|iframe_api/);
  for (const file of fs.readdirSync(path.join(SRC, "components/deck"))) {
    if (file !== "deck-player.tsx") assert.doesNotMatch(read(`components/deck/${file}`), /<iframe/, file);
  }
  assert.equal(read("components/deck/deck.tsx").match(/<DeckPlayer/g).length, 1);
  assert.match(read("components/deck/deck-page.tsx"), /youtubeWatchUrl\([\s\S]*deck\.openYouTube/);
});

test("a video starts by itself when its page stands still, or with a tap, and everything else ends it", () => {
  const deck = read("components/deck/deck.tsx");
  assert.equal(deck.match(/\bsetTap\(\(now\) =>/g).length, 2, "two ways in: the tap on the still, and the page that stands still");
  assert.match(deck, /if \(!starts \|\| !place \|\| !videoId\) return;\s*const id = window\.setTimeout\(/, "never at once: it has to stand still for a moment");
  assert.match(deck, /return \(\) => window\.clearTimeout\(id\);\s*\}, \[starts, place, videoId\]\);/, "and a swipe before that starts nothing");
  assert.match(deck, /const stands = open && !moving && sheet === null && !finished;/);
  assert.match(deck, /if \(tap && tap\.place !== place\) setTap\(null\);/, "another exercise, the days, the last screen");
  assert.match(deck, /if \(next\) onQuiet\(\);\s*showSheet\(next\);/, "any sheet");
  assert.equal(deck.match(/\bshowSheet\(/g).length, 1, "and there is no other way to open one");
  assert.match(deck, /const onMove = useCallback\(\(\) => \{\s*setMoving\(true\);\s*onQuiet\(\);/);
  assert.match(deck, /usePager\(\{[^}]*onMove, onStill \}\)/, "a finger that begins to swipe, an arrow, a tile");
  assert.match(deck, /visibilityState === "hidden"\) setTap\(null\)/, "the page in the background");
  const player = read("components/deck/deck-player.tsx");
  assert.equal(player.match(/\.start\(/g).length, 1);
  assert.match(player, /if \(!tap\) \{\s*linkRef\.current\?\.stop\(\);/);

  const { default: DeckPage } = require("../src/components/deck/deck-page.tsx");
  const [day] = viewDays([{ title: "A", exercises: [raw("a", `https://youtu.be/${V}`), raw("b", null)] }], "en");
  const html = (exercise, more = {}) =>
    renderToString(React.createElement(DeckPage, { lang: "en", exercise, ask: W.exerciseAsk(exercise), position: 0, current: true, loading: false, failed: false, onPlay() {}, onAllSteps() {}, pain: null, ...more }));
  assert.match(html(day.exercises[0]), /<button[^>]*aria-label="Play the video"/);
  assert.match(html(day.exercises[0], { loading: true }), /aria-label="The video is loading" aria-busy="true"/);
  for (const [why, out] of [["no video", html(day.exercises[1])], ["can't play here", html(day.exercises[0], { failed: true })], ["skipped by Alişan", html({ ...day.exercises[0], off: true })]])
    assert.doesNotMatch(out, /data-twa-play/, why);
});

test("when a video starts by itself: every single reason against it is enough", () => {
  const { startsByItself, visiblePart, STANDS_MS, START_LATE_MS, VISIBLE_PART } = require("../src/lib/video-start.ts");
  const yes = { open: true, still: true, sheet: false, hidden: false, video: true, playing: false, held: false, calm: false, saving: false, online: true };
  assert.equal(startsByItself(yes), true);
  for (const key of Object.keys(yes)) assert.equal(startsByItself({ ...yes, [key]: !yes[key] }), false, key);
  assert.deepEqual([STANDS_MS, START_LATE_MS, VISIBLE_PART], [250, 3500, 0.5]);
  const screen = { width: 400, height: 800 };
  assert.equal(visiblePart({ left: 0, right: 400, top: 100, bottom: 300 }, screen), 1);
  assert.equal(visiblePart({ left: 0, right: 400, top: 700, bottom: 900 }, screen), 0.5, "exactly half is not more than half");
  assert.equal(visiblePart({ left: 400, right: 800, top: 100, bottom: 300 }, screen), 0);
  assert.equal(visiblePart({ left: 0, right: 0, top: 0, bottom: 0 }, screen), 0);
});

test("nobody asked for a video that starts by itself: it never leaves a black box behind", () => {
  const player = read("components/deck/deck-player.tsx");
  assert.match(player, /else if \(update\.autoplayBlocked && wanted\.auto\) callsRef\.current\.onGiveUp\(\);/, "refused by the browser");
  assert.match(player, /if \(tap\.auto \|\| !navigator\.onLine\) return callsRef\.current\.onGiveUp\(\);/, "too late, or no connection");
  assert.match(player, /START_LATE_MS\)/);
  const deck = read("components/deck/deck.tsx");
  assert.match(deck, /const onGiveUp = useCallback\(\(\) => \{\s*setTap\(null\);\s*setHeld\(place\);/, "and it is not tried again on this exercise");
  assert.match(deck, /setHeld\(paused \? place : null\)/, "one the client paused stays paused");
  for (const rel of ["components/deck/deck.tsx", "components/daily/daily-sheet.tsx"]) {
    assert.match(read(rel), /navigator\.onLine/, rel);
    assert.match(read(rel), /deck\.noConnection/, `${rel} says it instead of YouTube's black box`);
  }
});

const PARTS = "../src/components/deck/deck-parts.tsx";
const plain = (element) => renderToString(element).replace(/<!-- -->/g, "");

test('"did you do the 5 before this too?": one line, its words, and the way back', () => {
  const { BeforeThis } = require(PARTS);
  const line = (asked, open, lang = "en") => plain(React.createElement(BeforeThis, { lang, asked, open, onYes() {}, onNo() {}, onUndo() {} }));
  const five = line({ kind: "ask", position: 5 }, 5);
  assert.match(five, /role="status"/, "read politely");
  assert.match(five, /Did you do the 5 before this too\?/);
  assert.match(five, />Tick them</);
  assert.match(line({ kind: "ask", position: 1 }, 1), /Did you do the one before this too\?[\s\S]*>Tick it</);
  assert.match(line({ kind: "ask", position: 5 }, 5, "tr"), /Bundan önceki 5 hareketi de yaptın mı\?[\s\S]*>Hepsini işaretle</);
  assert.doesNotMatch(line({ kind: "ask", position: 5 }, 0), /<button/, "ticked in the list meanwhile: nothing to ask");
  assert.doesNotMatch(line(null, 0), /<button|data-twa-on/);
  assert.match(line({ kind: "ticked", marks: [{}, {}, {}] }, 0), /3 ticked\.[\s\S]*>Undo</);
  const css = read("components/deck/deck.module.css");
  assert.doesNotMatch(/\.before \{([^}]*)\}/.exec(css)[1], /position: (absolute|fixed)/, "it lies over nothing");
  // On a wide screen the bar is on the right: the line stands over it there, and the text ends above the line.
  assert.match(css, /\.main:has\(\.before\[data-twa-on\]\) \.text \{\s*margin-bottom: calc\(132px/);
});

test("the bar of buttons is the same on every exercise; skipping an optional one stands on its page", () => {
  assert.doesNotMatch(read("components/deck/deck-dock.tsx"), /deck\.skip|onSkip/);
  const { default: DeckPage } = require("../src/components/deck/deck-page.tsx");
  const [day] = viewDays([{ title: "A", exercises: [raw("Hip Flexor Stretch", null, { instructions: "OPTIONAL!!!" })] }], "en");
  const page = (more = {}, lang = "en") =>
    plain(React.createElement(DeckPage, { lang, exercise: day.exercises[0], ask: W.exerciseAsk(day.exercises[0]), position: 0, current: true, loading: false, failed: false, skipped: false, onPlay() {}, onAllSteps() {}, pain: null, ...more }));
  assert.match(page({ onSkip() {} }), />Optional<\/span><button[^>]*data-twa-skip[^>]*>Skip this exercise</);
  assert.doesNotMatch(page(), /data-twa-skip/, "something was done of it, or it is not the one on the screen");
  assert.match(page({ skipped: true }), />Skipped</);
  const { coachWhatsAppUrl } = require("../src/lib/brand.ts");
  const { t } = require("../src/lib/i18n.ts");
  const chat = page({ onAskCoach: (name) => coachWhatsAppUrl(t("en", "deck.askCoachText", { day: "Upper body", name })) });
  assert.match(chat, /href="https:\/\/wa\.me\/\d+\?text=Upper%20body%2C%20Hip%20Flexor%20Stretch%3A%20"[^>]*data-twa-ask-coach/);
  assert.match(chat, />Ask Alişan</);
  assert.doesNotMatch(page(), /wa\.me/, "not in the staff preview");
});

test("Finish: the third, quiet way out asks once; the last screen says where the workout really is", () => {
  const { FinishSheet, FinishedScreen } = require(PARTS);
  const asks = [askOf(3, "10"), askOf(3, "10")];
  const session = W.workoutStep(W.newSession(asks), { type: "tick", position: 0, now: T0 }, asks);
  const sheet = plain(React.createElement(FinishSheet, { lang: "en", asks: asks.map((a, i) => ({ ...a, name: `e${i}` })), session, onFinish() {}, onDelete() {}, onClose() {} }));
  assert.match(sheet, /Finish and save[\s\S]*Keep going[\s\S]*Delete this workout</, "last and quiet");
  assert.doesNotMatch(sheet, /data-twa-delete-yes/, "one tap deletes nothing");
  const entry = { id: "x", dayNumber: 1, dayTitle: "Upper body", finishedAt: T0, seconds: 60, done: 1, leftOut: [], exercises: null };
  const end = (kept, lang = "en") => plain(React.createElement(FinishedScreen, { lang, entry, log: [entry], kept, pain: [], onWords() {}, onBack() {} }));
  assert.match(end("account"), />Saved\.</);
  for (const kept of ["sending", "waiting", "phone", "page", "nowhere"]) assert.doesNotMatch(end(kept), />Saved\.</, kept);
  assert.match(end("waiting"), />Saved on this phone\. It goes to your account when you(&#x27;|')re online\.</);
  assert.match(end("waiting", "tr"), />Bu telefonda kayıtlı\. İnternete bağlanınca hesabına da geçer\.</);
  assert.match(end("nowhere"), /Preview only/);
});

test("the deck calms down when the phone asks for less motion, and uses the theme's colours only", () => {
  const css = read("components/deck/deck.module.css");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.deck,\s*\.deck \* \{\s*animation: none !important;\s*transition: none !important;/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ""), /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
});

test("the list of all exercises: the count, half-done sets, the current one marked, the big button", () => {
  const { AllExercisesSheet } = require("../src/components/deck/deck-parts.tsx");
  const { partDone } = require("../src/components/workout/workout-text.ts");
  const [day] = viewDays([{ title: "Upper body", exercises: [raw("Press", null), raw("Row", null, { reps: "10", instructions: "OPTIONAL!!!" }), raw("Curl", null)] }], "en");
  const asks = day.exercises.map(W.exerciseAsk);
  const html = (session, lang = "en") =>
    renderToString(React.createElement(AllExercisesSheet, { lang, day, asks, session, onGo() {}, onAct: () => session, onFinish() {}, onClose() {} })).replace(/<!-- -->/g, "");
  let s = W.workoutStep(W.newSession(asks), { type: "tick", position: 0, now: T0 }, asks);
  s = W.workoutStep(s, { type: "go", position: 2, now: T0 }, asks);
  const half = html(s);
  assert.match(half, /0 of 3 exercises done/);
  assert.match(half, /1 of 3 sets done/);
  assert.match(half, /--p:33\.33/);
  assert.match(half, /3 × 10 reps · Optional/);
  assert.match(half, /Back to workout/);
  assert.equal(half.match(/aria-current="true"/g).length, 1);
  assert.match(half, /aria-current="true"[^>]*>(?:(?!<li).)*Curl/s, "the exercise on the screen");
  for (const position of [0, 2]) s = W.workoutStep(s, { type: "setAll", position, done: true, now: T0 }, asks);
  assert.match(html(s), /2 of 3 exercises done[\s\S]*Finish workout/, "the optional one does not hold it up");
  assert.match(html(s, "tr"), /2\/3 hareket tamam[\s\S]*Antrenmanı bitir/);
  assert.equal(partDone("en", askOf(null, "30 sec each side"), 1), "1 of 2 sides done");
  assert.equal(partDone("tr", askOf(3, "10"), 2), "2/3 set tamam");
});

test("a sheet's title and X stay at the top and its foot at the bottom, only the middle scrolls", () => {
  const Sheet = require("../src/components/sheet.tsx").default;
  const html = renderToString(React.createElement(Sheet, { title: "All steps", closeLabel: "Close", onClose() {}, foot: "foot" }, "text"));
  assert.match(html, /twa-sheet__head[\s\S]*aria-label="Close"[\s\S]*twa-sheet__body[^>]*>text<\/div><div class="twa-sheet__foot">foot/);
  const css = read("app/globals.css");
  assert.match(/\.twa-sheet \{([^}]*)\}/.exec(css)[1], /overflow: hidden/);
  assert.match(/\.twa-sheet__body \{([^}]*)\}/.exec(css)[1], /overflow-y: auto/);
  assert.match(css, /\.twa-sheet\[open\] \{\s*display: flex;/, "a closed dialog stays hidden");
});
