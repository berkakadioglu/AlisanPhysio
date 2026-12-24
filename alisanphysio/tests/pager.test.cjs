/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// What a finger on the workout's pages means (lib/pager), and the rules that
// keep the row from ever resting between two exercises. The gestures
// themselves run in a real browser: _design/gym/check.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const P = require("../src/lib/pager.ts");

const read = (rel) => fs.readFileSync(path.join(__dirname, "../src", rel), "utf8").replace(/\r\n/g, "\n");
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const W = 390;
/** The finger lets go at `dx`, having moved evenly for `ms`. */
const letGo = (dx, ms, width = W) => {
  const samples = Array.from({ length: 11 }, (_, k) => [1000 + (ms * k) / 10, (dx * k) / 10]);
  return P.swipeStep(dx, width, P.endSpeed(samples, dx, 1000 + ms));
};

test("the direction is decided after about 10 px, and up and down is the text's", () => {
  assert.equal(P.swipeAxis(0, 0), null);
  assert.equal(P.swipeAxis(9, -9), null, "a tap that trembles is a tap");
  assert.equal(P.swipeAxis(-10, 4), "x");
  assert.equal(P.swipeAxis(3, 10), "y");
  assert.equal(P.swipeAxis(12, 12), "y", "in doubt the text scrolls");
  assert.equal(P.swipeAxis(14, -11), "x");
});

test("the page follows the finger 1:1, a quarter of the way where there is no page, never more than one page", () => {
  const middle = { first: false, last: false };
  for (const dx of [-200, -1, 0, 37, 389]) assert.equal(P.followed(dx, W, middle), dx);
  assert.equal(P.followed(-900, W, middle), -W);
  assert.equal(P.followed(100, W, { first: true, last: false }), 25);
  assert.equal(P.followed(-100, W, { first: true, last: false }), -100);
  assert.equal(P.followed(-100, W, { first: false, last: true }), -25);
  assert.equal(P.followed(100, W, { first: true, last: true }), 25, "a day with one exercise");
});

test("letting go: past 22 % of the width is one exercise, however slowly; less goes back", () => {
  assert.equal(letGo(-87, 2000), 1);
  assert.equal(letGo(-85, 2000), 0);
  assert.equal(letGo(87, 2000), -1);
  assert.equal(letGo(-380, 100), 1, "never two");
  assert.equal(P.swipeStep(-195, W, 0), 1, "held half way and let go");
  assert.equal(P.swipeStep(-60, W, 0), 0, "held a little and let go");
  assert.equal(P.swipeStep(0, W, 0), 0);
  assert.equal(P.swipeStep(-50, 0, -1), 0, "a row that is not on the screen");
});

test("a flick counts from 14 px and 0.18 px/ms on", () => {
  assert.equal(letGo(-15, 60), 1);
  assert.equal(letGo(15, 60), -1);
  assert.equal(letGo(-14, 30), 0, "too short");
  assert.equal(letGo(-40, 400), 0, "too slow");
  assert.equal(P.swipeStep(-40, W, 0.5), 0, "thrown back to where it came from");
  assert.equal(P.swipeStep(-120, W, 0.5), 0, "also from past the 22 %");
  assert.equal(P.swipeStep(-120, W, 0.1), 1, "a finger that rolls back a little as it lifts is not thrown back");
});

test("the speed is that of the last 110 ms: a finger that stopped has none", () => {
  const swept = [[0, 0], [50, -60], [100, -120]];
  assert.equal(P.endSpeed(swept, -120, 1100), 0);
  assert.equal(P.endSpeed([], -120, 0), 0);
  assert.ok(Math.abs(P.endSpeed(swept, -120, 100) + 1.2) < 1e-9);
  assert.equal(P.endSpeed([[100, -40]], -40, 100), 0, "one sample: no division by nothing");
});

test("a sideways trackpad gesture is one exercise, also while it runs out; up and down is not ours", () => {
  let state = P.NO_WHEEL;
  let now = 0;
  const feed = (steps, gap = 16) => {
    let turned = 0;
    for (const [dx, dy = 0] of steps) {
      now += gap;
      const r = P.wheelStep(state, dx, dy, now);
      state = r.state;
      assert.equal(r.mine, Math.abs(dx) > Math.abs(dy));
      turned += r.step;
    }
    return turned;
  };
  assert.equal(feed(Array.from({ length: 60 }, (_, k) => [Math.max(1, 40 - k)])), 1);
  now += 300;
  assert.equal(feed([[-20], [-20], [-60], [-2]]), -1, "the next gesture, the other way");
  now += 300;
  assert.equal(feed([[4], [4], [3]]), 0, "a breath on the trackpad");
  now += 300;
  assert.equal(feed([[2, 40], [5, 80], [0, 30]]), 0, "the text scrolls");
  now += 300;
  assert.equal(feed([[100]]), 1, "a wheel with Shift");
});

test("no scroll container: the row stands at a whole page plus the finger, and the finger's part ends with it", () => {
  const css = read("components/deck/deck.module.css");
  const rule = (name) => new RegExp(`\\n\\${name} \\{([^}]*)\\}`).exec(css)[1];
  assert.match(rule(".pager"), /overflow: hidden/);
  assert.doesNotMatch(css, /scroll-snap/);
  assert.match(css, /\.pager,\n\.deck \.pager \* \{\n {2}touch-action: pan-y;/);
  assert.match(rule(".page"), /transform: translate3d\(calc\(\(var\(--i\) - var\(--at\)\) \* 100% \+ var\(--dx\)\), 0, 0\)/);
  assert.match(css, new RegExp(`\\.pager\\[data-twa-moving\\] \\.page \\{\\s*transition: transform ${P.MOVE_MS / 1000}s var\\(--e\\)`));

  const hook = code(read("components/deck/use-pager.ts"));
  assert.doesNotMatch(hook, /scrollTo|scrollLeft|onScroll/);
  // Set to anything but nothing in one place only: while a finger is down.
  assert.deepEqual(hook.match(/setProperty\("--dx", [^)]*\)/g), ['setProperty("--dx", `${d.dx}px`)', 'setProperty("--dx", "0px")', 'setProperty("--dx", "0px")']);
  assert.match(hook, /addEventListener\("touchmove", onTouchMove, \{ passive: false \}\)/);
  for (const end of ["pointerup", "pointercancel", "touchend", "touchcancel", "visibilitychange"]) assert.match(hook, new RegExp(`addEventListener\\("${end}"`), end);
  assert.match(hook, /ResizeObserver/, "turning the phone");
});

test("a quick finger on a busy phone: two moments are enough, and none of its way is lost", () => {
  const hook = code(read("components/deck/use-pager.ts"));
  assert.match(hook, /samples: \[\[event\.timeStamp, 0\]\]/, "it begins where the finger came down");
  assert.match(hook, /d\.from = Math\.sign\(dx\) \* DECIDE_PX/);
  assert.match(hook, /const onUp = [^{]*\{\s*onPointerMove\(event\);/, "where it was lifted counts too");
  assert.equal(P.swipeStep(-50, W, P.endSpeed([[0, 0]], -50, 80)), 1);
});

test("a sheet pulled down by its head: 90 px, or a flick", () => {
  assert.equal(P.pullCloses(91, 0), true);
  assert.equal(P.pullCloses(90, 0), false);
  assert.equal(P.pullCloses(40, 0.6), true);
  assert.equal(P.pullCloses(30, 3), false, "a tap that slipped");
  assert.equal(P.pullCloses(60, 0.3), false, "slow");
  assert.equal(P.pullCloses(60, -1), false, "pushed back up");
  assert.deepEqual(P.sampled([[0, 0], [100, 5], [200, 9]], [210, 12]), [[200, 9], [210, 12]], "only the last 110 ms are kept");
});
