/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The home page's own logic: the drawn exercises, the phone to try, the
// WhatsApp message of the month and "More days" in the booking.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const F = require("../src/lib/figure.ts");
const P = require("../src/lib/home-phone.ts");
const { monthMessage } = require("../src/lib/home-month.ts");
const { monthPicture } = require("../src/lib/share-picture.ts");
const { firstDays, FIRST_DAYS } = require("../src/lib/fms.ts");
const { MARKETING } = require("../src/lib/marketing-content.ts");

const HOME = path.join(__dirname, "../src/components/home");
const read = (file) => fs.readFileSync(path.join(HOME, file), "utf8");

// ---- The figure ------------------------------------------------------------

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test("a figure keeps its bones: every joint at its length, all the way through every exercise", () => {
  assert.equal(F.ALL_MOVES.length, 10);
  for (const move of F.ALL_MOVES) {
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const p = F.poseOf(move, t);
      for (const [name, a, b, length] of [
        ["torso", p.hip, p.shoulder, F.BONES.torso],
        ["near thigh", p.hip, p.nearKnee, F.BONES.thigh],
        ["near shin", p.nearKnee, p.nearAnkle, F.BONES.shin],
        ["far thigh", p.farHip, p.farKnee, F.BONES.thigh],
        ["far shin", p.farKnee, p.farAnkle, F.BONES.shin],
        ["upper arm", p.shoulder, p.elbow, F.BONES.upperArm],
        ["forearm", p.elbow, p.hand, F.BONES.forearm],
      ]) {
        assert.ok(Math.abs(distance(a, b) - length) < 0.01, `${move} at ${t}: ${name} is ${distance(a, b)}, not ${length}`);
      }
    }
  }
});

test("the shapes: no NaN at the top, half way and the bottom; the same shapes in the same order while it moves", () => {
  const outline = (move, t) => F.shapesOf(move, t).map((s) => [s.tag, s.part, s.width].join());
  for (const move of F.ALL_MOVES) {
    for (const t of [0, 0.5, 1]) {
      const shapes = F.shapesOf(move, t);
      assert.ok(shapes.length >= 7, `${move}: a whole figure`);
      for (const shape of shapes) {
        for (const [name, value] of Object.entries(shape.at)) {
          assert.match(value, /^[-\d.ML ]+$/, `${move} at ${t}: ${name}="${value}"`);
          for (const number of value.match(/-?[\d.]+/g)) assert.ok(Number.isFinite(Number(number)));
        }
      }
      assert.deepEqual(outline(move, t), outline(move, F.STILL), move);
    }
    assert.notDeepEqual(F.shapesOf(move, 0), F.shapesOf(move, 1), `${move} moves`);
  }
});

test("a repetition: down, hold, up, rest; a moving figure starts from the still pose without a jump", () => {
  assert.equal(F.repAt(0), 0);
  assert.equal(F.repAt(0.45), 1);
  assert.equal(F.repAt(0.95), 0);
  assert.ok(Math.abs(F.repAt(F.STILL_AT) - F.STILL) < 1e-9);
  for (let u = 0; u < 1; u += 0.01) {
    assert.ok(F.repAt(u) >= 0 && F.repAt(u) <= 1);
    assert.ok(Math.abs(F.repAt(u + 0.01) - F.repAt(u)) < 0.05, `no jump at ${u}`);
  }
});

test("only the phone's large figure and the closing one move, and they rest off screen, in a hidden tab and for less motion", () => {
  const uses = fs.readdirSync(HOME).filter((f) => f.endsWith(".tsx")).flatMap((f) => [...read(f).matchAll(/<MovingFigure/g)].map(() => f));
  assert.deepEqual(uses, ["home-page.tsx", "phone.tsx"]);
  const source = read("moving-figure.tsx");
  assert.match(source, /onScreen && !document\.hidden && !calm\.matches/);
  assert.match(source, /IntersectionObserver/);
  assert.match(source, /visibilitychange/);
  assert.doesNotMatch(source, /useState|innerHTML/, "no React work per frame");
});

// ---- The phone -------------------------------------------------------------

const taps = (state, count, at = 0) => Array.from({ length: count }).reduce((s, _, i) => P.tapPhone(s, at + i * 1000), state);

test("the phone: set, set, set, next exercise; the line changes with the first finished exercise", () => {
  let s = P.PHONE_START;
  assert.deepEqual(P.phoneButton(s), { does: "set", set: 1 });
  s = P.tapPhone(s, 1000);
  assert.deepEqual([P.phoneButton(s), s.finishedOne], [{ does: "set", set: 2 }, false]);
  s = P.tapPhone(s, 2000);
  assert.deepEqual([P.phoneButton(s), s.finishedOne], [{ does: "set", set: 3 }, false]);
  s = P.tapPhone(s, 3000);
  assert.deepEqual([P.phoneButton(s), s.finishedOne, s.open], [{ does: "next" }, true, "squat"]);
  assert.equal(P.isFinished(s, "squat"), true);
  s = P.tapPhone(s, 4000);
  assert.deepEqual([P.phoneButton(s), s.open], [{ does: "set", set: 1 }, "hinge"]);
});

test("the phone: all four done, then again from the start; the line stays", () => {
  const done = taps(P.PHONE_START, 15);
  assert.deepEqual(P.phoneButton(done), { does: "again" });
  assert.ok(P.PHONE_MOVES.every((move) => P.isFinished(done, move)));
  const again = P.tapPhone(done, 99000);
  assert.deepEqual(again, { ...P.PHONE_START, finishedOne: true });
  assert.equal(P.phoneClock(again, 99000), "0:00");
});

test("the phone: a small picture opens that exercise, and next goes to the first unfinished one", () => {
  let s = P.openOnPhone(P.PHONE_START, "press");
  assert.deepEqual([s.open, s.startedAt], ["press", null], "looking is not training");
  s = taps(s, 4);
  assert.equal(s.open, "squat");
  s = P.openOnPhone(s, "press");
  assert.deepEqual(P.phoneButton(s), { does: "next" });
  // Finishing in any order still ends with all four.
  for (const move of ["lunge", "squat", "hinge"]) s = taps(P.openOnPhone(s, move), 3);
  assert.deepEqual(P.phoneButton(s), { does: "again" });
});

test("the phone's clock starts with the first set and stops with the last", () => {
  assert.equal(P.phoneClock(P.PHONE_START, 5_000_000), "0:00");
  const one = P.tapPhone(P.PHONE_START, 10_000);
  assert.equal(P.phoneClock(one, 10_000), "0:00");
  assert.equal(P.phoneClock(one, 75_900), "1:05");
  assert.equal(P.phoneClock(one, 9_000), "0:00", "never negative");
  const done = taps(P.PHONE_START, 15, 0);
  assert.equal(P.phoneClock(done, 500_000), "0:14");
});

test("the phone is a demo: no storage, no requests, nothing of the app's own workout", () => {
  for (const file of fs.readdirSync(HOME).filter((f) => f.endsWith(".tsx"))) {
    const source = read(file);
    assert.doesNotMatch(source, /localStorage|sessionStorage|fetch\(|sendBeacon/, file);
    assert.doesNotMatch(source, /@\/lib\/(workout|outbox|records)|components\/(workout|deck)/, file);
    assert.doesNotMatch(source, /autoFocus|\.focus\(|preventDefault/, file);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "../src/lib/home-phone.ts"), "utf8"), /^import (?!type)/m);
  assert.deepEqual(Object.keys(MARKETING.phone.exercises), [...P.PHONE_MOVES]);
});

// ---- The message of the month ----------------------------------------------

test("the WhatsApp card shows this month as it is in Istanbul, in both languages", () => {
  const { exampleName } = MARKETING.month.link;
  const at = (lang, iso) => monthMessage(lang, exampleName[lang], new Date(iso));
  assert.deepEqual(at("en", "2026-12-23T10:00:00Z"), {
    picture: { lines: ["December", "program"], number: "12" },
    title: "Your December program is ready",
    description: "Tap to open it on your phone.",
    address: "trainwithalisan.com/your-name/december-2026",
  });
  assert.deepEqual(at("tr", "2026-12-23T10:00:00Z"), {
    picture: { lines: ["Aralık", "programı"], number: "12" },
    title: "Aralık programın hazır",
    description: "Telefonunda açmak için dokun.",
    address: "trainwithalisan.com/adin-soyadin/aralik-2026",
  });
  // 22:30 UTC on 31 December is already January in Istanbul.
  assert.equal(at("tr", "2026-12-31T22:30:00Z").address, "trainwithalisan.com/adin-soyadin/ocak-2027");
  assert.equal(at("en", "2026-12-31T20:30:00Z").address, "trainwithalisan.com/your-name/december-2026");
  // The same words as the picture the real link shows.
  assert.deepEqual(at("tr", "2027-05-10T00:00:00Z").picture, monthPicture("2027-05-01", "tr"));
});

// ---- "More days" -----------------------------------------------------------

test("the booking shows the first eight open days, and the rest behind 'More days'", () => {
  const days = (count) => Array.from({ length: count }, (_, i) => i);
  assert.equal(FIRST_DAYS, 8);
  assert.deepEqual(firstDays(days(10), false), { shown: days(8), more: true });
  assert.deepEqual(firstDays(days(10), true), { shown: days(10), more: false });
  assert.deepEqual(firstDays(days(8), false), { shown: days(8), more: false });
  assert.deepEqual(firstDays([], false), { shown: [], more: false });
  // /fms keeps its row with every day.
  const booking = fs.readFileSync(path.join(__dirname, "../src/components/free-call-booking.tsx"), "utf8");
  assert.match(booking, /useState\(variant === "page"\)/);
  assert.match(booking, /firstDays\(days, allDays\)/);
});

// ---- Styles ----------------------------------------------------------------

test("the home page's styles use tokens only, and every class exists", () => {
  const modules = { home: ["home-page.tsx", "pain-card.tsx", "cv.tsx"], phone: ["phone.tsx"], figure: ["figure.tsx"], booking: ["home-page.tsx"], site: ["../marketing-navbar.tsx", "../marketing-footer.tsx"],
    "../site/program-strip": ["../site/program-strip.tsx"], "../site/call-bar": ["../site/call-bar.tsx"], "../site/sign-in-panel": ["../site/sign-in-panel.tsx"], "../site/phone-menu": ["../site/phone-menu.tsx"] };
  for (const [name, users] of Object.entries(modules)) {
    const css = read(`${name}.module.css`).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i, `${name}: a colour outside globals.css`);
    const classes = new Set([...css.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]));
    const variable = name === "booking" ? "booking" : "styles";
    for (const user of users) {
      for (const [, used] of read(user).matchAll(new RegExp(`\\b${variable}\\.(?!module)(\\w+)`, "g"))) assert.ok(classes.has(used), `${user}: .${used} is not in ${name}.module.css`);
    }
  }
});

test("a select of the public pages has its own look, readable in both themes", () => {
  const css = fs.readFileSync(path.join(__dirname, "../src/app/globals.css"), "utf8").replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const block = (selector) => css.split(`\n${selector} {\n`)[1]?.split("\n}")[0] ?? assert.fail(`${selector} is missing`);
  for (const [selector, scheme] of [[".twa", "light"], [".dark .twa", "dark"]]) {
    const theme = block(selector);
    assert.match(theme, new RegExp(`(^|\\s)color-scheme: ${scheme};`), selector);
    // The arrow is a picture, so it carries the text colour itself.
    assert.equal(/--twa-chevron: .*stroke='%23([0-9a-f]{6})'/.exec(theme)?.[1], /--twa-text: #([0-9a-f]{6});/.exec(theme)[1], `${selector}: the arrow is not in the text colour`);
  }
  assert.match(block(".twa select:not([multiple])"), /appearance: none;\n\s*background-image: var\(--twa-chevron\);/);
  // "background:" on a field would wipe out the arrow.
  for (const [name, styles] of [["globals.css", css], ["booking.module.css", read("booking.module.css")]]) {
    for (const [rule, selectors] of styles.matchAll(/([^{}]*\bselect\b[^{}]*)\{[^}]*\}/g)) assert.doesNotMatch(rule, /\sbackground:/, `${name}: ${selectors.trim()}`);
  }
});
