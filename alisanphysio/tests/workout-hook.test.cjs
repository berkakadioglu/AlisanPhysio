/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Round 1c's workout behaviour above lib/workout, without a browser:
// - useProgrammeWorkout (components/workout/use-programme-workout.ts) under
//   a tiny hooks-by-index stand-in for React, a fixed clock and a null scope
//   (memory only): the quick tick circle, the double tap guard, the Up next
//   pause / resume (never a tap), Not yet, the Finish panel's hold, the
//   fast / slow clock, Finish and save with "Also mark the other N as done";
// - the Up next card's effect: an IntersectionObserver at 0.5 under the
//   sticky strip and visibilitychange, nothing document-wide;
// - the Finish panel's checkbox reaching onFinishSave.
// The reducer itself is tested in tests/workout.test.cjs.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

// --- a hooks-by-index React stand-in for the modules of components/workout ---
let active = null;
const proxy = {};
for (const name of ["useState", "useRef", "useMemo", "useCallback", "useEffect", "useLayoutEffect", "useSyncExternalStore", "useId"]) {
  proxy[name] = (...args) => active[name](...args);
}
proxy.forwardRef = (render) => ({ $$forwardRef: true, render });
const WORKOUT_DIR = path.join(__dirname, "../src/components/workout") + path.sep;
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "react" && parent && parent.filename.startsWith(WORKOUT_DIR)) return proxy;
  return load.call(this, request, parent, isMain);
};
const { useProgrammeWorkout } = require("../src/components/workout/use-programme-workout.ts");
const UpNextCard = require("../src/components/workout/up-next-card.tsx").default;
const WorkoutStrip = require("../src/components/workout/workout-strip.tsx").default;
Module._load = load;
const { DOUBLE_TAP_MS, UP_NEXT_MS } = require("../src/lib/workout.ts");

const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

/** Renders `use(props)` with persistent slots; effects run after each render, a setState renders again. */
function renderer(use) {
  const slots = [];
  let index = 0;
  let pending = [];
  let dirty = false;
  let ids = 0;
  const hooks = {
    useState(init) {
      const k = index++;
      if (!slots[k]) slots[k] = { value: typeof init === "function" ? init() : init };
      const slot = slots[k];
      return [
        slot.value,
        (v) => {
          const next = typeof v === "function" ? v(slot.value) : v;
          if (!Object.is(next, slot.value)) {
            slot.value = next;
            dirty = true;
          }
        },
      ];
    },
    useRef(init) {
      const k = index++;
      if (!slots[k]) slots[k] = { current: init };
      return slots[k];
    },
    useMemo(fn, deps) {
      const k = index++;
      if (slots[k] && same(slots[k].deps, deps)) return slots[k].value;
      slots[k] = { value: fn(), deps };
      return slots[k].value;
    },
    useCallback: (fn, deps) => hooks.useMemo(() => fn, deps),
    useEffect(fn, deps) {
      const k = index++;
      const slot = slots[k];
      if (slot && deps && same(slot.deps, deps)) return;
      pending.push(() => {
        slot?.cleanup?.();
        const cleanup = fn();
        slots[k] = { deps, cleanup: typeof cleanup === "function" ? cleanup : null };
      });
    },
    useLayoutEffect: (fn, deps) => hooks.useEffect(fn, deps),
    useSyncExternalStore: (_subscribe, _get, getServer) => getServer(),
    useId() {
      const k = index++;
      if (!slots[k]) slots[k] = { id: `id-${++ids}` };
      return slots[k].id;
    },
  };
  let props;
  let out;
  function render(next = props) {
    props = next;
    for (let pass = 0; pass < 20; pass++) {
      active = hooks;
      index = 0;
      pending = [];
      dirty = false;
      out = use(props);
      const effects = pending;
      pending = [];
      effects.forEach((run) => run());
      active = null;
      if (!dirty) return out;
    }
    throw new Error("render loop");
  }
  return {
    render,
    /** Run `fn(current)` like an event handler, then render what it committed. */
    act(fn) {
      active = hooks;
      try {
        fn(out);
      } finally {
        active = null;
      }
      return render();
    },
    get current() {
      return out;
    },
    unmount() {
      for (const slot of slots) slot?.cleanup?.();
    },
  };
}

// --- a minimal browser: window / document listeners, intervals, the clock ----
function withBrowser(run) {
  return async () => {
    const saved = { window: globalThis.window, document: globalThis.document, now: Date.now };
    const listeners = [];
    const intervals = [];
    const target = (name) => ({
      addEventListener: (type, fn, options) => listeners.push({ on: name, type, fn, options }),
      removeEventListener: (type, fn) => {
        const i = listeners.findIndex((l) => l.on === name && l.type === type && l.fn === fn);
        if (i >= 0) listeners.splice(i, 1);
      },
    });
    const clock = { now: 1_700_000_000_000 };
    globalThis.window = {
      ...target("window"),
      setInterval: (fn, ms) => intervals.push({ fn, ms, cleared: false }) - 1,
      clearInterval: (id) => {
        if (intervals[id]) intervals[id].cleared = true;
      },
    };
    globalThis.document = { ...target("document"), visibilityState: "visible" };
    Date.now = () => clock.now;
    try {
      await run({ clock, listeners, intervals, liveInterval: () => intervals.filter((i) => !i.cleared) });
    } finally {
      Date.now = saved.now;
      for (const key of ["window", "document"]) {
        if (saved[key] === undefined) delete globalThis[key];
        else globalThis[key] = saved[key];
      }
    }
  };
}

const ex = (key, name, sets, reps, instructions = null) => ({ key, name, dose: null, sets, reps, videoId: null, externalUrl: null, instructions });
const DAYS = [
  {
    title: "Lower body",
    exercises: [
      ex("1", "Clamshell", 3, "10"),
      ex("2", "Bridge", 2, "10"),
      ex("3", "Plank", 1, "10"),
      ex("4", "Copenhagen", 2, "8", "Optional"),
    ],
  },
  { title: "Mobility", exercises: [ex("5", "Cat Cow", 1, "10")] },
];

/** A mounted hook with the workout of day 1 started at the clock's time. */
function started() {
  const r = renderer(useProgrammeWorkout);
  r.render({ days: DAYS, scope: null });
  assert.equal(r.current.ready, true, "storage read (memory only) after mount");
  r.act((w) => w.start(0));
  assert.equal(r.current.run.session.open, 0);
  return r;
}
/** Advance the clock by `ms`, then act. */
const later = (b, r, ms, fn) => {
  b.clock.now += ms;
  return r.act(fn);
};
const session = (r) => r.current.run.session;

test("the hook's API: no playing / play / pointer hold any more; quickTick, notYet, pause / resume, open", withBrowser(async () => {
  const r = renderer(useProgrammeWorkout);
  const w = r.render({ days: DAYS, scope: null });
  for (const gone of ["playing", "play", "hold"]) assert.equal(gone in w, false, `${gone} is gone`);
  for (const fn of ["quickTick", "notYet", "pauseUpNext", "resumeUpNext", "open", "toggle", "next", "finishSave"]) assert.equal(typeof w[fn], "function", fn);
}));

test("the quick tick circle: all units or none, no open change, no card, no scroll; the 600 ms double tap guard", withBrowser(async (b) => {
  const r = started();
  const seq = r.current.scroll.seq;
  later(b, r, 100, (w) => w.quickTick(2));
  assert.equal(session(r).ticks[2], 0, "a quick second tap after Start is ignored");
  later(b, r, DOUBLE_TAP_MS, (w) => w.quickTick(2));
  assert.equal(session(r).ticks[2], 1, "Plank: done");
  later(b, r, 1000, (w) => w.quickTick(1));
  assert.deepEqual(session(r).ticks, [0, 2, 1, 0], "Bridge: both sets at once");
  assert.equal(session(r).open, 0, "no row opened");
  assert.equal(session(r).upNext, null, "no Up next card");
  assert.equal(r.current.scroll.seq, seq, "nothing scrolled");
  later(b, r, 200, (w) => w.quickTick(1));
  assert.equal(session(r).ticks[1], 2, "a double tap does not clear it again");
  later(b, r, DOUBLE_TAP_MS, (w) => w.quickTick(1));
  assert.equal(session(r).ticks[1], 0, "filled: a tap clears it");
  later(b, r, 1000, (w) => w.quickTick(3));
  assert.equal(session(r).ticks[3], 2, "an unanswered optional ticked from its circle counts as Do it");
  assert.equal(session(r).accepted[3], true);
  later(b, r, 1000, (w) => w.quickTick(0));
  assert.equal(session(r).ticks[0], 0, "the open row has no circle: ignored");
}));

test("Up next: pause / resume keep the time and never touch the double tap guard; the clock is slow while paused", withBrowser(async (b) => {
  const r = started();
  for (const box of [0, 1, 2]) later(b, r, 1000, (w) => w.tick(0, box));
  const at = b.clock.now;
  assert.deepEqual(session(r).upNext, { from: 0, spentMs: 0, since: at, held: false }, "the card appeared, running");
  assert.equal(r.current.scroll.target.type, "card", "scrolled into view once");
  const seq = r.current.scroll.seq;
  assert.deepEqual(b.liveInterval().map((i) => i.ms), [250], "a running countdown re-renders 4× a second");

  later(b, r, 300, (w) => w.pauseUpNext());
  assert.deepEqual(session(r).upNext, { from: 0, spentMs: 300, since: null, held: false }, "paused, its time kept");
  assert.deepEqual(b.liveInterval().map((i) => i.ms), [15_000], "a paused card does not tick");
  // 400 ms after the pause but 700 ms after the last tick: the pause was not a tap.
  later(b, r, 400, (w) => w.quickTick(1));
  assert.equal(session(r).ticks[1], 2, "the circle works right after a pause");
  later(b, r, 10_000, () => {});
  b.liveInterval()[0].fn(); // the slow clock: a paused card never runs out
  assert.equal(session(r).open, 0, "still on the card's row after 10 s paused");
  later(b, r, 0, (w) => w.resumeUpNext());
  assert.deepEqual(session(r).upNext, { from: 0, spentMs: 300, since: b.clock.now, held: false }, "resumed where it was");
  assert.equal(r.current.scroll.seq, seq, "pause and resume never scroll");
  assert.deepEqual(b.liveInterval().map((i) => i.ms), [250]);

  b.clock.now += UP_NEXT_MS - 300;
  b.liveInterval()[0].fn(); // the countdown ran out
  r.render();
  assert.equal(session(r).open, 2, "moved on to the next unfinished row (Bridge is done)");
}));

test("Not yet holds for good, and a quick second tap does not land on Next exercise", withBrowser(async (b) => {
  const r = started();
  for (const box of [0, 1, 2]) later(b, r, 1000, (w) => w.tick(0, box));
  later(b, r, 1000, (w) => w.notYet());
  assert.equal(session(r).upNext.held, true);
  assert.deepEqual(b.liveInterval().map((i) => i.ms), [15_000]);
  later(b, r, 200, (w) => w.next());
  assert.equal(session(r).open, 0, "the double tap is ignored");
  const held = session(r);
  later(b, r, 0, (w) => w.resumeUpNext());
  later(b, r, 0, (w) => w.pauseUpNext());
  assert.equal(session(r), held, "a held card never resumes or pauses: nothing changes");
  b.clock.now += UP_NEXT_MS * 2;
  b.liveInterval()[0].fn();
  r.render();
  assert.equal(session(r).open, 0, "and never moves on by itself");
  later(b, r, DOUBLE_TAP_MS, (w) => w.next());
  assert.equal(session(r).open, 1, "Next exercise");
}));

test("the Finish panel and How to do it hold the card; Finish and save with the checkbox marks the rest", withBrowser(async (b) => {
  const r = started();
  for (const box of [0, 1, 2]) later(b, r, 1000, (w) => w.tick(0, box));
  later(b, r, 1000, (w) => w.askFinish());
  assert.equal(r.current.panel, "finish");
  assert.equal(session(r).upNext.held, true, "opening the Finish panel stops the countdown");
  later(b, r, 1000, (w) => w.askFinish());
  assert.equal(r.current.panel, null, "Finish again closes it");

  const r2 = started();
  for (const box of [0, 1, 2]) later(b, r2, 1000, (w) => w.tick(0, box));
  later(b, r2, 1000, (w) => w.setPanel("finish"));
  assert.equal(r2.current.panel, "finish");
  assert.equal(session(r2).upNext.held, true, "setPanel('finish') holds too");

  const r3 = started();
  for (const box of [0, 1, 2]) later(b, r3, 1000, (w) => w.tick(0, box));
  later(b, r3, 1000, (w) => w.act({ type: "hold" })); // How to do it expanded (workout-rows passes this)
  assert.equal(session(r3).upNext.held, true);
  later(b, r3, 1000, (w) => w.finishSave(true));
  assert.equal(r3.current.run, null, "finished");
  const entry = r3.current.log[0];
  assert.deepEqual([entry.done, entry.marked, entry.total, entry.leftOut], [1, 2, 3, []], "Bridge and Plank marked; the optional one does not count");
  assert.equal(r3.current.doneFor(0), entry, "the done card");
  assert.equal(r3.current.lastFor(0), entry, "Last done counts it");

  const r4 = started();
  later(b, r4, 1000, (w) => w.tick(0, 0));
  later(b, r4, 1000, (w) => w.finishSave(false));
  assert.deepEqual([r4.current.log[0].done, r4.current.log[0].marked, r4.current.log[0].leftOut], [0, 0, ["Clamshell", "Bridge", "Plank"]]);
}));

test("thumbnail and head: open never closes, and a quick second tap on the head does not close the row", withBrowser(async (b) => {
  const r = started();
  later(b, r, 1000, (w) => w.open(2));
  assert.equal(session(r).open, 2);
  later(b, r, 200, (w) => w.toggle(2));
  assert.equal(session(r).open, 2, "the head moved under the finger: ignored");
  later(b, r, DOUBLE_TAP_MS, (w) => w.toggle(2));
  assert.equal(session(r).open, null, "a deliberate tap closes it");
  later(b, r, 1000, (w) => w.open(2));
  later(b, r, 1000, (w) => w.open(2));
  assert.equal(session(r).open, 2, "the thumbnail never closes the row");
}));

// --- the Up next card's effect ----------------------------------------------

/** Calls the card as a function with stand-in hooks (ref.current = a fake element) and runs its effect. */
function mountCard(props, { observer = true, sticky = "57px" } = {}) {
  const saved = { io: globalThis.IntersectionObserver, cs: globalThis.getComputedStyle, doc: globalThis.document };
  const observers = [];
  const listeners = [];
  const calls = [];
  const el = { nodeName: "DIV" };
  if (observer) {
    globalThis.IntersectionObserver = class {
      constructor(callback, options) {
        this.callback = callback;
        this.options = options;
        this.observed = [];
        this.disconnected = false;
        observers.push(this);
      }
      observe(node) {
        this.observed.push(node);
      }
      disconnect() {
        this.disconnected = true;
      }
    };
  } else delete globalThis.IntersectionObserver;
  globalThis.getComputedStyle = (node) => ({ getPropertyValue: (name) => (node === el && name === "--twa-sticky-h" ? sticky : "") });
  globalThis.document = {
    visibilityState: "visible",
    addEventListener: (type, fn) => listeners.push({ type, fn }),
    removeEventListener: (type, fn) => {
      const i = listeners.findIndex((l) => l.type === type && l.fn === fn);
      if (i >= 0) listeners.splice(i, 1);
    },
  };
  const effects = [];
  active = { useRef: () => ({ current: el }), useEffect: (fn) => effects.push(fn) };
  try {
    UpNextCard({
      lang: "en",
      kind: "next",
      target: null,
      leftoverName: null,
      fraction: 0,
      counting: true,
      onNotYet: () => calls.push("notYet"),
      onPause: () => calls.push("pause"),
      onResume: () => calls.push("resume"),
      onNext() {},
      onFinish() {},
      onSkipOptional() {},
      onDoIt() {},
      onGoBack() {},
      ...props,
    });
  } finally {
    active = null;
  }
  const cleanups = effects.map((fn) => fn()).filter(Boolean);
  return {
    el,
    observers,
    listeners,
    calls,
    report: (ratio) => observers[0].callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]),
    visibility(state) {
      globalThis.document.visibilityState = state;
      for (const l of listeners.filter((x) => x.type === "visibilitychange")) l.fn();
    },
    unmount() {
      cleanups.forEach((fn) => fn());
      globalThis.IntersectionObserver = saved.io;
      globalThis.getComputedStyle = saved.cs;
      if (saved.doc === undefined) delete globalThis.document;
      else globalThis.document = saved.doc;
    },
  };
}

test("the Up next card pauses below half on screen (under the sticky strip) or on a hidden page, and resumes", () => {
  const card = mountCard({});
  try {
    assert.equal(card.observers.length, 1, "one IntersectionObserver");
    const [io] = card.observers;
    assert.deepEqual(io.observed, [card.el]);
    assert.equal(io.options.threshold, 0.5, "at least half on screen");
    assert.equal(io.options.rootMargin, "-57px 0px 0px 0px", "the sticky strip covers the top of the screen");
    assert.deepEqual(card.listeners.map((l) => l.type), ["visibilitychange"], "no pointer, wheel, touch or key listeners");
    card.report(0.3);
    card.report(0.8);
    card.report(0);
    card.report(0.5);
    assert.deepEqual(card.calls, ["pause", "resume", "pause", "resume"]);
    card.visibility("hidden");
    card.visibility("visible");
    assert.deepEqual(card.calls.slice(4), ["pause", "resume"]);
    card.report(0.2);
    card.visibility("visible");
    assert.deepEqual(card.calls.slice(6), ["pause", "pause"], "visible again but off screen: still paused");
    card.unmount();
    assert.equal(io.disconnected, true);
    assert.deepEqual(card.listeners, []);
    assert.equal(card.calls.at(-1), "pause", "a card that goes while counting keeps its time");
  } catch (error) {
    card.unmount();
    throw error;
  }
});

test("the Up next card watches nothing when it does not count (held, optional-next, leftover, reduced motion); no IntersectionObserver: it runs", () => {
  const idle = mountCard({ counting: false });
  assert.equal(idle.observers.length, 0);
  assert.deepEqual(idle.listeners, []);
  idle.unmount();
  assert.deepEqual(idle.calls, [], "nothing paused or resumed");

  const old = mountCard({}, { observer: false });
  assert.deepEqual(old.calls, ["resume"], "without IntersectionObserver the card counts as on screen");
  old.visibility("hidden");
  assert.deepEqual(old.calls, ["resume", "pause"]);
  old.unmount();

  const noStrip = mountCard({}, { sticky: "" });
  assert.equal(noStrip.observers[0].options.rootMargin, "-0px 0px 0px 0px");
  noStrip.unmount();
});

// --- the Finish panel's checkbox --------------------------------------------

/** Every element of a React element tree (props.children walked). */
function* walk(node) {
  if (Array.isArray(node)) {
    for (const child of node) yield* walk(child);
    return;
  }
  if (!node || typeof node !== "object") return;
  yield node;
  yield* walk(node.props?.children);
}

test("the Finish panel: the checkbox starts unchecked and its state reaches onFinishSave", () => {
  const saves = [];
  const props = {
    lang: "en",
    dayTitle: "Lower body",
    minutes: 12,
    progress: 0.3,
    panel: "finish",
    markCount: 2,
    onJump() {},
    onFinish() {},
    onPanel() {},
    onFinishSave: (markRest) => saves.push(markRest),
    onDiscard() {},
    edgeClassName: "",
    padClassName: "",
  };
  // The strip itself, once, to reach its FinishActions element.
  const stripHooks = renderer((p) => WorkoutStrip.render(p, null));
  const tree = stripHooks.render(props);
  const actionsEl = [...walk(tree)].find((n) => typeof n.type === "function" && n.type.name === "FinishActions");
  assert.ok(actionsEl, "the Finish panel renders FinishActions");
  const panel = renderer((p) => actionsEl.type(p));
  const parts = () => {
    const nodes = [...walk(panel.current)];
    return {
      box: nodes.find((n) => n.type === "input"),
      save: nodes.find((n) => n.type === "button" && n.props.children === "Finish and save"),
    };
  };
  panel.render(actionsEl.props);
  assert.equal(parts().box.props.checked, false, "unchecked");
  assert.equal(parts().box.props.type, "checkbox");
  parts().save.props.onClick();
  panel.act(() => parts().box.props.onChange({ target: { checked: true } }));
  assert.equal(parts().box.props.checked, true);
  parts().save.props.onClick();
  assert.deepEqual(saves, [false, true]);

  // Opening the panel again mounts FinishActions afresh: unchecked again.
  const again = renderer((p) => actionsEl.type(p));
  again.render(actionsEl.props);
  assert.equal([...walk(again.current)].find((n) => n.type === "input").props.checked, false);
});
