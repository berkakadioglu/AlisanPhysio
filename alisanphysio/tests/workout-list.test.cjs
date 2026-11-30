/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Workout mode inside the programme list: the server render of ProgrammeView
// (browse mode, storage never read while rendering), the parts of the open
// row rendered on their own (tick buttons, ring timer, Up next card, strip,
// done card, Does it hurt?), and the pure wording helpers
// (components/workout/workout-text). The session logic is tested in
// tests/workout.test.cjs.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { renderToString } = require("react-dom/server");

const h = React.createElement;
const W = require("../src/lib/workout.ts");
const text = require("../src/components/workout/workout-text.ts");
const ProgrammeView = require("../src/components/programme-view/programme-view.tsx").default;
const TickButtons = require("../src/components/workout/tick-buttons.tsx").default;
const RingTimer = require("../src/components/workout/ring-timer.tsx").default;
const UpNextCard = require("../src/components/workout/up-next-card.tsx").default;
const WorkoutStrip = require("../src/components/workout/workout-strip.tsx").default;
const HurtPanel = require("../src/components/workout/hurt-panel.tsx").default;
const { DoneCard, TrainingNow } = require("../src/components/workout/day-status.tsx");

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
const LOWER = {
  title: "Lower body",
  exercises: [
    ex("1-1", "Mini-Band Clamshell", { reps: "8-12 reps each side" }),
    ex("1-2", "Spanish Squat", { videoId: null, dose: null, sets: null, reps: null }),
    ex("1-3", "Hip Flexor Stretch", { sets: null, reps: "20 sec each side", dose: "20 sec each side", videoId: "bcdefghijkl" }),
  ],
};
const DAILY = {
  title: "Daily Physiotherapy Routine",
  exercises: [ex("2-1", "Daily Physiotherapy Routine", { sets: null, reps: null, dose: null, instructions: "Goal: Neural mobility for daily life." })],
};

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
    const html = renderToString(element);
    assert.equal(touched, 0, "window.localStorage was read during render");
    return html;
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else delete globalThis.window;
  }
}
const view = (props) => render(h(ProgrammeView, { notes: null, workoutScope: "prog-1", ...props }));
/** The opening tag of the first element carrying `attr`. */
const tagWith = (html, attr) => {
  const i = html.indexOf(attr);
  assert.ok(i >= 0, `${attr} rendered`);
  return html.slice(html.lastIndexOf("<", i), html.indexOf(">", i) + 1);
};

// ---------------------------------------------------------------------------
// ProgrammeView on the server: browse mode

test("a day with several exercises: Training now? and Start workout under the heading (EN and TR), no strip", () => {
  for (const [lang, title, start] of [
    ["en", "Training now?", "Start workout"],
    ["tr", "Antrenmandasın mı?", "Antrenmana başla"],
  ]) {
    const html = view({ lang, days: [LOWER, DAILY], initialDay: 0 });
    assert.ok(html.includes(title), `${lang}: ${title}`);
    assert.ok(html.includes(start), `${lang}: ${start}`);
    assert.match(html, /data-twa-now/);
    assert.doesNotMatch(html, /data-twa-strip|role="progressbar"/, "no strip before Start");
    assert.doesNotMatch(html, /data-twa-done|data-twa-busy/);
    assert.doesNotMatch(html, /Last done|Son yapılış/, "the log is read after mount only");
    assert.match(tagWith(html, 'aria-label="' + (lang === "en" ? "Training days" : "Antrenman günleri") + '"'), /sticky top-0/, "the day bar is sticky in browse mode");
    assert.ok(html.indexOf(title) > html.indexOf("Lower body</h2>"), "under the day heading");
  }
});

test("a day with ONE exercise: no card, its row starts open with one 'Mark as done today' (not pressed)", () => {
  const html = view({ lang: "en", days: [LOWER, DAILY], initialDay: 1 });
  assert.doesNotMatch(html, /data-twa-now|Training now\?|Start workout/);
  const tick = tagWith(html, 'aria-label="Mark as done today"');
  assert.match(tick, /aria-pressed="false"/);
  assert.equal((html.match(/aria-pressed=/g) || []).length, 1, "ONE tick button");
  assert.match(html, /aria-expanded="true"/, "the row starts open");
  assert.ok(html.includes("At your own pace."), "the free dose line");
  assert.ok(html.includes("Neural mobility for daily life."), "the goal");
  assert.ok(html.includes("Does it hurt?"));
  assert.ok(html.includes("How to do it") === false, "no How to do it without cues");
  // Turkish
  const tr = view({ lang: "tr", days: [DAILY] });
  assert.match(tagWith(tr, 'aria-label="Bugün yaptım"'), /aria-pressed="false"/);
});

test("a row without a video shows the neutral tile: no play button, no 'No video' label", () => {
  const html = view({ lang: "en", days: [LOWER] });
  const tile = tagWith(html, "data-twa-no-video");
  assert.match(tile, /^<span /, "a span, not a button");
  assert.match(tile, /aria-hidden="true"/);
  assert.match(tile, /bg-pill/);
  assert.doesNotMatch(html, /No video/);
  assert.doesNotMatch(html, /Play Spanish Squat video/, "no play button for the row without a video");
  assert.ok(html.includes("Play Mini-Band Clamshell video"), "rows with a video keep theirs");
});

test("a row with no dose at all reads 'At your own pace' in its head", () => {
  const en = view({ lang: "en", days: [LOWER] });
  assert.ok(en.includes("At your own pace<"), "the head's dose line");
  const tr = view({ lang: "tr", days: [LOWER] });
  assert.ok(tr.includes("Kendi temponda<"));
});

test("phones: the list runs edge to edge (bleeding through the page padding), today's card from sm up", () => {
  const link = view({ lang: "en", days: [LOWER], bleed: true });
  assert.match(link, /<ol class="mt-2 border-y border-border bg-surface sm:overflow-hidden sm:rounded-2xl sm:border -mx-5 sm:mx-0"/);
  const shell = view({ lang: "en", days: [LOWER] });
  assert.match(shell, /<ol class="[^"]*-mx-4 sm:mx-0"/, "inside the dashboard shell");
  assert.doesNotMatch(shell, /<ol class="[^"]*\brounded-2xl\b(?!.*sm:)/);
});

// ---------------------------------------------------------------------------
// The open row's parts

const ask = (sets, reps) => W.exerciseAsk({ name: "X", sets, reps, instructions: null });

test("tick buttons: toggle buttons with a STABLE label; Set N in a grid; sets x sides one line per set", () => {
  const one = render(h(TickButtons, { lang: "en", ask: ask(1, "10"), count: 1, onTick() {} }));
  assert.match(one, /aria-pressed="true"[^>]*aria-label="Mark as done"/);
  assert.ok(one.includes(">Done<"), "the visible text says Done when pressed");

  const sets = render(h(TickButtons, { lang: "en", ask: ask(4, "8-12"), count: 1, onTick() {} }));
  assert.equal((sets.match(/aria-pressed="true"/g) || []).length, 1);
  assert.equal((sets.match(/aria-pressed="false"/g) || []).length, 3);
  assert.match(sets, /grid-cols-2/, "4 boxes as 2 × 2");
  assert.match(sets, /aria-label="Set 2"[^>]*class="[^"]*border-brand text-foreground ring-1 ring-inset ring-brand/, "the next one has the accent border");
  assert.doesNotMatch(sets, /bg-brand-solid/, "never the solid CTA colour");

  const sides = render(h(TickButtons, { lang: "en", ask: ask(3, "20 sec each side"), count: 0, onTick() {} }));
  assert.equal((sides.match(/>Set \d</g) || []).length, 3, "a Set N caption per line");
  assert.ok(sides.includes('aria-label="Set 2, First side"'));
  assert.ok(sides.includes('aria-label="Set 3, Other side"'));
});

test("tickGroups: labels and box numbers for every layout", () => {
  const boxes = (a, single) => text.tickGroups("en", a, single).flatMap((g) => g.boxes.map((b) => [b.box, b.aria, b.pressedLabel]));
  assert.deepEqual(boxes(ask(1, "10")), [[0, "Mark as done", "Done"]]);
  assert.deepEqual(boxes(ask(3, "10"), true), [[0, "Mark as done today", "Done today"]], "a one-exercise day: ONE button");
  assert.deepEqual(boxes(ask(2, "8-12 reps each side")), [[0, "Set 1", "Set 1"], [1, "Set 2", "Set 2"]], "reps each side: one unit per set");
  assert.deepEqual(boxes(ask(1, "30-45 sec each side")), [[0, "First side", "First side"], [1, "Other side", "Other side"]]);
  assert.deepEqual(boxes(ask(2, "20 sec each side")), [
    [0, "Set 1, First side", "First side"],
    [1, "Set 1, Other side", "Other side"],
    [2, "Set 2, First side", "First side"],
    [3, "Set 2, Other side", "Other side"],
  ]);
  assert.deepEqual(text.tickGroups("en", ask(5, "10")).map((g) => g.columns), [3]);
  assert.deepEqual(text.tickGroups("tr", ask(2, "10"))[0].boxes.map((b) => b.label), ["1. set", "2. set"]);
});

test("the ring timer: counting down, extra time with a check, armed for the other side, done", () => {
  const a = ask(1, "30-45 sec each side");
  const T0 = 1_700_000_000_000;
  let s = W.newSession([a], T0);
  s = W.workoutStep(s, { type: "ring", position: 0, now: T0 }, [a]);
  const running = text.ringView("en", a, W.timerState(s, [a], 0, T0 + 10_000), W.timedUnit(s, [a], 0), s.ticks[0]);
  assert.deepEqual(running, { clock: "0:20", small: "left", side: "First side", hint: "Tap to pause.", aria: "Timer: 0:20 left" });

  s = W.workoutStep(s, { type: "clock", now: T0 + 35_000 }, [a]);
  const extra = text.ringView("en", a, W.timerState(s, [a], 0, T0 + 35_000), W.timedUnit(s, [a], 0), s.ticks[0]);
  assert.equal(extra.clock, null, "a big check");
  assert.equal(extra.small, "+0:05");
  assert.equal(extra.side, "First side", "still the side just reached");
  assert.equal(extra.hint, "Done. Keep going up to 0:45 if you like, or tap to stop.");

  s = W.workoutStep(s, { type: "clock", now: T0 + 60_000 }, [a]);
  const armed = text.ringView("en", a, W.timerState(s, [a], 0, T0 + 60_000), W.timedUnit(s, [a], 0), s.ticks[0]);
  assert.deepEqual([armed.clock, armed.small, armed.side, armed.hint], ["0:30", "tap to start", "Other side", "Tap the circle for the other side."]);

  const html = render(h(RingTimer, { lang: "en", ask: a, state: W.timerState(s, [a], 0, T0 + 60_000), unit: W.timedUnit(s, [a], 0), ticks: 1, onPress() {} }));
  assert.match(html, /aria-label="Timer: 0:30 tap to start"/);
  assert.match(html, /width="128"/, "a 128 px ring");
  assert.ok(html.includes(">Other side<"), "the side as plain text");

  const done = text.ringView("en", a, { phase: "done", remainingMs: 0, extraMs: 0, fraction: 1 }, { side: 1, set: 1 }, 2);
  assert.deepEqual([done.clock, done.small, done.side, done.hint], [null, "done", null, "All done here."]);
  const fixed = W.exerciseAsk({ name: "Y", sets: 3, reps: "20 sec", instructions: null });
  assert.equal(text.ringView("en", fixed, { phase: "idle", remainingMs: 20_000, extraMs: 0, fraction: 0 }, { side: 0, set: 2 }, 1).hint, "Tap the circle for the next set.");
  assert.equal(text.ringView("en", fixed, { phase: "extra", remainingMs: 0, extraMs: 0, fraction: 1 }, { side: 0, set: 1 }, 1).hint, "Done.");
  assert.equal(text.ringView("en", fixed, { phase: "idle", remainingMs: 20_000, extraMs: 0, fraction: 0 }, { side: 0, set: 1 }, 0).hint, "Tap the circle to start.");
  assert.equal(text.formatClock(1500, true), "0:02");
  assert.equal(text.formatClock(1500), "0:01");
  assert.equal(text.formatClock(185_000), "3:05");
});

const target = ex("1-2", "Leg Curl", { dose: "3 × 8–12", videoId: null });
const card = (props) =>
  render(
    h(UpNextCard, {
      lang: "en",
      target: null,
      leftoverName: null,
      fraction: 0,
      counting: false,
      onNotYet() {},
      onPause() {},
      onResume() {},
      onNext() {},
      onFinish() {},
      onSkipOptional() {},
      onDoIt() {},
      onGoBack() {},
      ...props,
    }),
  );

test("the Up next card: a tinted Not yet, Next exercise with its label drawn twice (the copy clipped to the fill)", () => {
  const next = card({ kind: "next", target, fraction: 0.4, counting: true });
  assert.ok(next.includes(">Up next<") && next.includes("Leg Curl") && next.includes("3 × 8–12"));
  assert.match(next, /data-twa-upnext="next"/);

  // Not yet: its own tinted style (brand tint background, brand text), never the main button's.
  const notYet = tagWith(next, "data-twa-notyet");
  assert.match(notYet, /^<button type="button"/);
  assert.match(notYet, /\bbg-brand-tint\b/);
  assert.match(notYet, /\btext-brand\b(?!-)/);
  assert.doesNotMatch(notYet, /bg-brand-solid|border-border|text-foreground/, "not the main button, not the outline button");
  assert.match(notYet, /min-h-\[54px\]/, "a big target");
  assert.ok(next.includes(">Not yet<"));

  // The main button: the real label in the button's colours, then an aria-hidden copy on the fill, clipped to 40 %.
  assert.match(next, /<button type="button" class="relative [^"]*\bbg-brand-solid\b[^"]*\btext-brand-solid-fg\b[^"]*"><span>Next exercise<\/span>/);
  assert.equal((next.match(/>Next exercise</g) || []).length, 2, "the label is drawn twice");
  const fill = tagWith(next, "data-twa-fill");
  assert.match(fill, /^<span aria-hidden="true" class="absolute inset-0 [^"]*bg-\[var\(--brand-solid-fill\)\] text-\[var\(--brand-solid-fill-fg\)\]/, "the khaki fill, ink label");
  assert.match(fill, /style="clip-path:inset\(0 60% 0 0\);-webkit-clip-path:inset\(0 60% 0 0\)"/, "clipped to the fill width");
  assert.match(fill, /motion-safe:transition-\[clip-path\]/, "no motion with reduced motion");
  assert.doesNotMatch(next, /style="width:/, "no width-animated layer under the label any more");

  // Paused (off screen, page hidden): it still counts, Not yet stays, the fill keeps its width.
  const paused = card({ kind: "next", target, fraction: 0.4, counting: true });
  assert.equal(paused, next);

  // Held (or reduced motion): no Not yet, nothing filled, the label still once for screen readers.
  const held = card({ kind: "next", target, fraction: 0, counting: false });
  assert.doesNotMatch(held, /Not yet|data-twa-notyet/, "held: Not yet goes");
  assert.match(tagWith(held, "data-twa-fill"), /clip-path:inset\(0 100% 0 0\)/, "nothing filled");
  assert.equal((held.match(/aria-hidden="true"[^>]*data-twa-fill/g) || []).length, 1);
  assert.equal(card({ kind: "next", target, fraction: 1.7, counting: true }).includes("clip-path:inset(0 0% 0 0)"), true, "clamped");

  const optional = card({ kind: "optional-next", target, counting: false });
  assert.ok(optional.includes("Up next · optional"));
  assert.ok(optional.includes("Optional today. Skipping doesn’t count as missed."));
  assert.ok(optional.includes(">Skip today<") && optional.includes(">Do it<"));
  assert.doesNotMatch(optional, /data-twa-fill|Not yet/, "no fill");

  const last = card({ kind: "last-done", counting: true, fraction: 0.25 });
  assert.ok(last.includes("Last one done. Nice work.") && last.includes("Not yet"));
  assert.equal((last.match(/>Finish and save</g) || []).length, 2, "the label twice");
  assert.match(tagWith(last, "data-twa-fill"), /clip-path:inset\(0 75% 0 0\)/);

  const leftover = card({ kind: "leftover", leftoverName: "Spanish Squat" });
  assert.ok(leftover.includes("That was the last one in the list."));
  assert.ok(leftover.includes("Go back to Spanish Squat"));
  assert.equal((leftover.match(/>Finish and save</g) || []).length, 1);
  assert.doesNotMatch(leftover, /data-twa-fill|Not yet/, "no fill, no Not yet");

  const tr = card({ lang: "tr", kind: "next", target, fraction: 0.5, counting: true });
  assert.ok(tr.includes(">Henüz değil<"));
  assert.equal((tr.match(/>Sıradaki hareket</g) || []).length, 2);
});

const strip = (panel, props = {}) =>
  render(
    h(WorkoutStrip, {
      lang: "en",
      dayTitle: "Lower body",
      minutes: 24,
      progress: 0.5,
      panel,
      markCount: 0,
      onJump() {},
      onFinish() {},
      onPanel() {},
      onFinishSave() {},
      onDiscard() {},
      edgeClassName: "-mx-5",
      padClassName: "px-5",
      ...props,
    }),
  );

test("the strip: '<Day> · N min', Finish, a labelled progress line without numbers, the inline panels", () => {
  const html = strip(null);
  assert.match(html, /^<div class="sticky top-0/);
  assert.ok(html.includes("Lower body · 24 min"));
  assert.match(html, /aria-label="Go to the current exercise"/);
  assert.ok(html.includes(">Finish<"));
  assert.doesNotMatch(html, /Cancel/);
  assert.match(html, /role="progressbar" aria-label="Workout progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"/);
  assert.doesNotMatch(html, /50%</, "no numbers on screen");
  assert.doesNotMatch(html, /data-twa-all-days|All days/, "no ‹ without onAllDays (a one-day program)");
  const finish = strip("finish");
  for (const s of ["Finish here?", "What you ticked is saved.", "Keep going", "Finish and save", "Discard instead"]) assert.ok(finish.includes(s), s);
  assert.doesNotMatch(finish, /role="dialog"/, "inline, not a dialog");
  assert.doesNotMatch(finish, /type="checkbox"/, "nothing to mark: no checkbox");
  const discard = strip("discard");
  for (const s of ["Discard this workout?", "Your ticks are cleared and nothing is saved.", "Keep going", "Discard workout"]) assert.ok(discard.includes(s), s);
  assert.doesNotMatch(strip("discard", { markCount: 3 }), /type="checkbox"/, "the checkbox is the Finish panel's only");
});

test("the strip on a program with 2+ days: a 44 px '‹' at its left, labelled All days (EN and TR)", () => {
  const html = strip(null, { onAllDays() {} });
  const back = tagWith(html, "data-twa-all-days");
  assert.match(back, /^<button type="button"/);
  assert.match(back, /aria-label="All days"/);
  assert.match(back, /\bh-11 w-11\b/, "a 44 px target");
  assert.ok(html.indexOf("data-twa-all-days") < html.indexOf('aria-label="Go to the current exercise"'), "at the strip's left");
  assert.match(html, /<span aria-hidden="true" class="-mt-1">‹<\/span>/);
  assert.match(strip(null, { lang: "tr", onAllDays() {} }), /aria-label="Tüm günler"/);
  // Everything else as before.
  assert.ok(html.includes("Lower body · 24 min") && html.includes(">Finish<"));
});

test("the Finish panel: an unchecked 'Also mark the other N as done' above Finish and save, only when N > 0", () => {
  const three = strip("finish", { markCount: 3 });
  const box = tagWith(three, 'type="checkbox"');
  assert.match(box, /^<input /);
  assert.doesNotMatch(box, /checked/, "unchecked");
  const id = box.match(/id="([^"]+)"/)[1];
  assert.match(three, new RegExp(`<label for="${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}" class="[^"]*min-h-11`), "a real label, a 44 px row");
  assert.ok(three.includes(">Also mark the other 3 as done<"));
  assert.ok(three.indexOf('type="checkbox"') < three.indexOf(">Finish and save<"), "above Finish and save");
  assert.ok(strip("finish", { markCount: 1 }).includes(">Also mark the other one as done<"), "a natural singular");
  const tr = strip("finish", { lang: "tr", markCount: 2 });
  assert.ok(tr.includes(">Kalan 2 hareketi de yapıldı olarak işaretle<"));
  assert.ok(strip("finish", { lang: "tr", markCount: 1 }).includes(">Kalan hareketi de yapıldı olarak işaretle<"));
  const { markRestLabel } = require("../src/components/workout/workout-strip.tsx");
  assert.equal(markRestLabel("en", 4), "Also mark the other 4 as done");
});

/** No <button> inside another one (the quick tick circle is the head button's sibling). */
function assertNoNestedButtons(html) {
  let depth = 0;
  for (const m of html.matchAll(/<(\/?)button\b/g)) {
    depth += m[1] ? -1 : 1;
    assert.ok(depth <= 1, "a button inside a button");
  }
  assert.equal(depth, 0);
}

test("workout rows: collapsed rows end in a 44 px quick tick circle (empty / filled), the open row keeps its chevron", () => {
  const WorkoutRows = require("../src/components/workout/workout-rows.tsx").default;
  const QuickTick = require("../src/components/workout/quick-tick.tsx").default;
  const day = {
    title: "Lower body",
    exercises: [
      ex("r-1", "Clamshell", { videoId: null, sets: 3, reps: "10", dose: "3 × 10" }),
      ex("r-2", "Bridge", { videoId: null, sets: 2, reps: "10", dose: "2 × 10" }),
      ex("r-3", "Plank", { sets: 1, reps: "30 sec", dose: "30 sec" }),
      ex("r-4", "Side Lying Lift", { videoId: null, sets: 3, reps: "10", dose: "3 × 10" }),
      ex("r-5", "Copenhagen", { videoId: null, sets: 2, reps: "8", dose: "2 × 8", instructions: "Optional" }),
    ],
  };
  const asks = day.exercises.map(W.exerciseAsk);
  const T0 = 1_700_000_000_000;
  let s = W.newSession(asks, T0); // row 0 open
  s = W.workoutStep(s, { type: "quickTick", position: 2, now: T0 + 1000 }, asks); // Plank: done from its circle
  s = W.workoutStep(s, { type: "tick", position: 3, box: 0, now: T0 + 2000 }, asks); // Side Lying: 1 of 3
  s = W.workoutStep(s, { type: "skipOptional", position: 4, now: T0 + 3000 }, asks); // Copenhagen: skipped
  const noop = () => {};
  const workout = { asks: [asks], now: T0 + 4000, reducedMotion: false, act: noop, toggle: noop, open: noop, quickTick: noop, tick: noop, ring: noop, next: noop, notYet: noop, pauseUpNext: noop, resumeUpNext: noop };
  const html = render(
    h("ol", null, h(WorkoutRows, { lang: "en", day, dayIndex: 0, run: { dayIndex: 0, fp: "x", session: s }, workout, gutter: { pad: "px-4", bleed: "-mx-4" }, registerRow: noop })),
  );
  assertNoNestedButtons(html);
  const circles = [...html.matchAll(/<button[^>]*data-twa-quick-tick[^>]*>/g)].map((m) => m[0]);
  assert.equal(circles.length, 3, "Bridge, Plank and Side Lying Lift: not the open row, not the skipped one");
  assert.match(tagWith(html, 'aria-label="Mark Bridge as done"'), /aria-pressed="false"/);
  assert.match(tagWith(html, 'aria-label="Mark Plank as done"'), /aria-pressed="true"/, "filled: done from its circle");
  assert.match(tagWith(html, 'aria-label="Mark Side Lying Lift as done"'), /aria-pressed="false"/, "partly ticked shows empty");
  assert.ok(html.includes(">1 of 3 done<"), "the partial line stays");
  assert.doesNotMatch(html, /Mark Clamshell as done/, "the open row has no circle");
  assert.doesNotMatch(html, /Mark Copenhagen as done/, "a skipped row is unchanged");
  assert.ok(html.includes("Skipped today: Copenhagen"));
  for (const tag of circles) assert.match(tag, /\bh-11 w-11\b/, "a 44 px target");
  assert.equal((html.match(/lucide-chevron-down/g) || []).length, 1, "one chevron: the open row's");
  // Each circle is the head button's sibling: the head button closes right before it.
  for (const m of html.matchAll(/<button[^>]*data-twa-quick-tick/g)) assert.equal(html.slice(m.index - 9, m.index), "</button>");
  // The thumbnails of collapsed rows still open their row.
  assert.ok(html.includes('aria-label="Play Plank video"'));

  // The circle on its own: an empty ring vs a filled accent circle with a check, tokens only.
  const empty = render(h(QuickTick, { lang: "en", name: "Bridge", done: false, onPress: noop }));
  assert.match(empty, /border-2 border-muted-foreground/);
  assert.doesNotMatch(empty, /<svg/, "no check");
  const full = render(h(QuickTick, { lang: "en", name: "Bridge", done: true, onPress: noop }));
  assert.match(full, /bg-brand text-background/);
  assert.match(full, /<svg/, "a check");
  assert.match(render(h(QuickTick, { lang: "tr", name: "Köprü", done: false, onPress: noop })), /aria-label="Köprü hareketini yapıldı olarak işaretle"/);
});

test("the done card and Does it hurt?: WhatsApp buttons only when a number is set", () => {
  const entry = { dayNumber: 2, dayTitle: "Lower body", finishedAt: 0, minutes: 41, done: 24, total: 25, leftOut: ["Spanish Squat"] };
  const without = render(h(DoneCard, { lang: "en", entry, dayTitle: "Lower body", onAgain() {} }));
  assert.ok(without.includes("Lower body done"));
  assert.ok(without.includes("41 min · partial. Kept on this phone for now."));
  assert.doesNotMatch(without, /wa\.me|Tell Alişan/, "no number: no button");
  assert.ok(without.includes("Start this day again"));
  assert.match(without, /data-twa-done/);

  const withNumber = render(h(DoneCard, { lang: "en", entry, dayTitle: "Lower body", number: "905321234567" }));
  const href = "https://wa.me/905321234567?text=" + encodeURIComponent("Lower body done, 41 min. Left out: Spanish Squat.");
  assert.ok(withNumber.includes(`href="${href.replace(/&/g, "&amp;")}"`), "prefilled text");
  assert.match(withNumber, /target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(withNumber, /Start this day again/, "no link without onAgain (one-exercise day)");

  const hurt = render(h(HurtPanel, { lang: "en", name: "Leg Curl", number: "905321234567", initiallyOpen: true }));
  assert.match(hurt, /<ol class="list-decimal/);
  for (const s of ["Stop the movement.", "Try again slower, with a smaller range.", "Still painful? Leave it unticked and tell Alişan."]) assert.ok(hurt.includes(s), s);
  assert.ok(hurt.includes("https://wa.me/905321234567?text=" + encodeURIComponent("Hi Alişan, Leg Curl hurts in today’s workout.")));
  assert.ok(hurt.includes("Message Alişan"));
  const noNumber = render(h(HurtPanel, { lang: "en", name: "Leg Curl", initiallyOpen: true }));
  assert.doesNotMatch(noNumber, /wa\.me|Message Alişan/);
  assert.match(render(h(HurtPanel, { lang: "en", name: "Leg Curl" })), /aria-expanded="false"/, "collapsed by default");

  const now = render(h(TrainingNow, { lang: "en", onStart() {}, lastDone: "Last done Monday · 41 min" }));
  assert.match(now, /bg-brand-solid[^"]*text-brand-solid-fg/);
  assert.ok(now.includes("Tick your sets as you go. The next exercise opens for you."));
  assert.ok(now.includes("Last done Monday · 41 min"));
});

// ---------------------------------------------------------------------------
// The wording helpers

test("Last done: today, yesterday, the weekday within 6 days, else a short date (EN and TR)", () => {
  const now = new Date(2026, 10, 28, 18, 0).getTime(); // Saturday 28 Nov 2026, local time
  const at = (d, hh = 9) => new Date(2026, 10, d, hh, 0).getTime();
  assert.equal(text.lastDoneWhen("en", at(28, 7), now), "today");
  assert.equal(text.lastDoneWhen("en", at(27, 23), now), "yesterday");
  assert.equal(text.lastDoneWhen("en", at(25), now), "Wednesday");
  assert.equal(text.lastDoneWhen("tr", at(25), now), "Çarşamba");
  assert.equal(text.lastDoneWhen("en", at(22), now), "Sunday", "6 days ago");
  assert.equal(text.lastDoneWhen("en", at(21), now), "21 Nov", "a week ago: a short date");
  assert.equal(text.lastDoneWhen("tr", at(12), now), "12 Kas");
  assert.equal(text.lastDoneWhen("en", now + 60_000, now), "today", "a clock a bit ahead");

  const entry = (minutes) => ({ dayNumber: 1, dayTitle: "Lower body", finishedAt: at(28, 7), minutes, done: 1, total: 1, leftOut: [] });
  assert.equal(text.lastDoneText("en", entry(41), now), "Last done today · 41 min");
  assert.equal(text.lastDoneText("tr", entry(41), now), "Son yapılış: bugün · 41 dk");
  assert.equal(text.lastDoneText("en", entry(null), now), "Last done today");

  const log = [entry(null), { ...entry(null), dayNumber: 2, finishedAt: at(27) }];
  assert.equal(text.todayEntryFor(log, 1, now), log[0]);
  assert.equal(text.todayEntryFor(log, 2, now), null, "yesterday's entry is not 'Done today'");
  assert.ok(text.sameLocalDay(at(28, 0), at(28, 23)));
});

test("the done summary and the WhatsApp texts", () => {
  const entry = { dayNumber: 2, dayTitle: "Lower body", finishedAt: 0, minutes: 41, done: 25, total: 25, leftOut: [] };
  assert.equal(text.doneSummary("en", entry), "41 min · everything ticked. Kept on this phone for now.");
  assert.equal(text.doneSummary("en", { ...entry, done: 24 }), "41 min · partial. Kept on this phone for now.");
  assert.equal(text.doneSummary("en", { ...entry, minutes: null, done: 1, total: 1 }), "Everything ticked. Kept on this phone for now.");
  assert.equal(text.doneSummary("tr", entry), "41 dk · hepsi tiklendi. Şimdilik bu telefonda duruyor.");
  // The Finish panel marked the rest: everything is done, though not all of it was ticked.
  const marked = { ...entry, done: 22, marked: 3 };
  assert.equal(text.doneSummary("en", marked), "41 min · everything done. Kept on this phone for now.");
  assert.equal(text.doneSummary("tr", marked), "41 dk · hepsi tamam. Şimdilik bu telefonda duruyor.");
  assert.equal(text.doneSummary("en", { ...marked, minutes: null }), "Everything done. Kept on this phone for now.");
  assert.equal(text.doneSummary("en", { ...entry, done: 22, marked: 0 }), "41 min · partial. Kept on this phone for now.");
  assert.equal(text.doneSummary("en", { ...entry, marked: 0 }), "41 min · everything ticked. Kept on this phone for now.", "all ticked stays 'ticked'");
  assert.equal(text.doneMessage("en", { ...marked, leftOut: [] }), "Lower body done, 41 min.", "nothing left out");
  // A real finish with the checkbox: lib's finishEntry → the summary, and "Last done" counts it like any other.
  const asks = ["A", "B", "C"].map((name) => W.exerciseAsk({ name, sets: 1, reps: "10", instructions: null }));
  const T0 = 1_700_000_000_000;
  const s = W.workoutStep(W.newSession(asks, T0), { type: "tick", position: 0, box: 0, now: T0 + 120_000 }, asks);
  const real = W.finishEntry(s, asks, { dayNumber: 1, dayTitle: "Lower body" }, T0 + 180_000, { markRest: true });
  assert.deepEqual([real.done, real.marked, real.total, real.leftOut], [1, 2, 3, []]);
  assert.equal(text.doneSummary("en", real), "2 min · everything done. Kept on this phone for now.");
  assert.equal(text.lastDoneText("en", real, T0 + 200_000), `Last done ${text.lastDoneWhen("en", real.finishedAt, T0 + 200_000)} · 2 min`);
  assert.equal(text.doneMessage("en", entry), "Lower body done, 41 min.");
  assert.equal(text.doneMessage("en", { ...entry, done: 23, leftOut: ["Spanish Squat", "Leg Curl"] }), "Lower body done, 41 min. Left out: Spanish Squat, Leg Curl.");
  assert.equal(text.doneMessage("en", { ...entry, dayTitle: "Daily Physiotherapy Routine", minutes: null }), "Daily Physiotherapy Routine done.");
  assert.equal(text.hurtMessage("en", "Leg Curl"), "Hi Alişan, Leg Curl hurts in today’s workout.");
});

test("the hold / own pace line and the head's dose line", () => {
  assert.equal(text.holdLine("en", ask(1, "8 reps, hold 3-5 sec")), "Hold 3-5 sec on every rep");
  assert.equal(text.holdLine("tr", ask(1, "8 reps, hold 3-5 sec")), "Her tekrarda 3-5 sn bekle");
  assert.equal(text.holdLine("en", ask(null, null)), "At your own pace.");
  assert.equal(text.holdLine("en", ask(3, "8-12")), null, "plain reps show neither");
  assert.equal(text.holdLine("en", ask(1, "30 sec")), null);
  assert.equal(text.doseLine("en", null), "At your own pace");
  assert.equal(text.doseLine("en", "3 × 8–12"), "3 × 8–12");
});
