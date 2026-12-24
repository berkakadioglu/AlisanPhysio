/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The line under the day's name: it never says "Saved" for something the
// account did not confirm, and a screen reader hears only the worrying ones.
require("./load-ts.cjs");
require.extensions[".css"] = (module) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, name) => String(name) }) };
};
const { test } = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { renderToString } = require("react-dom/server");
const { saveState, isWorrying } = require("../src/lib/save-state.ts");
const SaveLine = require("../src/components/workout/save-line.tsx").default;
const W = require("../src/lib/workout.ts");

const base = { preview: false, ticked: true, changedAt: 100, onPhone: true, toAccount: true, savedAt: 100, waiting: true, welcome: false };
const say = (over) => saveState({ ...base, ...over });

test("every line of the table", () => {
  assert.equal(say({ savedAt: 90 }), "saving", "on its way");
  assert.equal(say({}), "saved", "the account has the last change");
  assert.equal(say({ savedAt: 90, waiting: false }), "phone", "offline, or no answer after 4 s");
  assert.equal(say({ savedAt: null, toAccount: false }), "phone", "/p, staff's own program, before 0027");
  assert.equal(say({ savedAt: null, waiting: false, onPhone: false }), "none", "neither has it");
  assert.equal(say({ savedAt: null, toAccount: false, onPhone: false }), "none");
  assert.equal(say({ onPhone: false }), "saved", "a browser that keeps nothing: the account does");
  assert.equal(say({ welcome: true, savedAt: 90 }), "back");
  for (const ticked of [true, false]) assert.equal(say({ preview: true, ticked, welcome: true, savedAt: 100 }), "preview", "the staff preview, always");
  assert.equal(say({ ticked: false }), null, "nothing before the first tick");
});

test('it says "Saved" only when the account confirmed the last change, whatever else is true', () => {
  const bools = [true, false];
  for (const preview of bools) for (const ticked of bools) for (const onPhone of bools) for (const toAccount of bools) for (const waiting of bools) for (const welcome of bools)
    for (const savedAt of [null, 0, 99, 100, 101]) {
      const state = saveState({ preview, ticked, changedAt: 100, onPhone, toAccount, savedAt, waiting, welcome });
      if (state === "saved") assert.ok(toAccount && savedAt >= 100);
      if (state === "phone") assert.ok(onPhone);
      if (state === "none") assert.ok(!onPhone && !(toAccount && savedAt >= 100));
    }
  assert.deepEqual(["preview", "back", "saving", "saved", "phone", "none", null].filter(isWorrying), ["phone", "none"]);
});

test("the line itself, EN and TR; read out only when something is wrong", () => {
  const asks = [W.exerciseAsk({ name: "Press", sets: 3, reps: "10", instructions: null })];
  const session = { ...W.workoutStep(W.newSession(asks), { type: "tick", position: 0, now: 100 }, asks), id: "w" };
  const html = (over = {}, lang = "en") =>
    renderToString(React.createElement(SaveLine, { lang, session, preview: false, onPhone: true, account: { saved: new Map(), trouble: false }, welcome: false, onWelcomed() {}, ...over }));
  const spoken = (out) => /<span role="status" class="sr-only">([^<]*)<\/span>/.exec(out)[1];
  const shown = (out) => /data-twa-save="(\w+)"[\s\S]*<span>([^<]*)<\/span><\/p>/.exec(out)?.slice(1) ?? null;
  assert.deepEqual(shown(html()), ["saving", "Saving"]);
  assert.deepEqual(shown(html({ account: { saved: new Map([["w", 100]]), trouble: false } }, "tr")), ["saved", "Kaydedildi"]);
  assert.deepEqual(shown(html({ account: { saved: new Map([["w", 99]]), trouble: true } })), ["phone", "Saved on this phone"]);
  assert.deepEqual(shown(html({ account: { saved: new Map([["other", 100]]), trouble: false } })), ["saving", "Saving"], "another workout's answer is not this one's");
  assert.deepEqual(shown(html({ account: null, onPhone: false }, "tr")), ["none", "Kaydedilemedi, sayfayı açık tut"]);
  assert.deepEqual(shown(html({ preview: true, account: null, session: W.newSession(asks) }, "tr")), ["preview", "Önizleme, kayda geçmez"]);
  assert.deepEqual(shown(html({ welcome: true })), ["back", "Welcome back"]);
  assert.equal(shown(html({ session: W.newSession(asks) })), null);
  assert.equal(spoken(html()), "");
  assert.equal(spoken(html({ account: { saved: new Map([["w", 100]]), trouble: false } })), "");
  assert.equal(spoken(html({ account: null })), "Saved on this phone");
  assert.equal(spoken(html({ account: null, onPhone: false })), "Not saved, keep this page open");
});
