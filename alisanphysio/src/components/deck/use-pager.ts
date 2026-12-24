"use client";

/**
 * The deck's pages, moved by this hook alone and not by a scroll position: a
 * page stands at `(--i - --at) * 100% + --dx`, `--at` is a whole number and
 * `--dx` is only ever set while a finger is down. So the row can't rest
 * between two exercises, whatever ends the gesture. What a gesture means is
 * decided in lib/pager.
 *
 * A swipe moves the row itself and then tells the deck; an arrow, a tile, a
 * key or the set button changes `at`, and the row follows. Either way a move
 * that is still going is finished at once when the next one begins.
 */
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { DECIDE_PX, endSpeed, followed, MOVE_MS, NO_WHEEL, sampled, swipeAxis, swipeStep, wheelStep, type Sample } from "@/lib/pager";

export const prefersStill = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** The transition runs (deck.module.css). */
const MOVING = "data-twa-moving";
/** A click this soon after a swipe is the swipe's own. */
const OWN_CLICK_MS = 50;
/** Firefox counts a mouse wheel in lines. */
const LINE_PX = 16;

interface Drag {
  id: number;
  x: number;
  y: number;
  /** Sideways, from this far on; null while the direction is open. */
  from: number | null;
  dx: number;
  samples: Sample[];
}

export function usePager({
  at,
  count,
  onStep,
  onMove,
  onStill,
}: {
  at: number;
  count: number;
  /** A gesture turned to this page. */
  onStep: (position: number) => void;
  /** The pages begin to move, under a finger or by themselves. */
  onMove: () => void;
  /** They lie in their place again. */
  onStill: () => void;
}): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  /** The page the row shows, or is on its way to. */
  const shown = useRef(at);
  const drag = useRef<Drag | null>(null);
  const timer = useRef(0);
  const now = useRef({ at, count, onStep, onMove, onStill });
  useLayoutEffect(() => {
    now.current = { at, count, onStep, onMove, onStill };
  }, [at, count, onStep, onMove, onStill]);

  // Another page from outside: an arrow, a tile, a key, the list, the set button.
  useLayoutEffect(() => {
    const el = ref.current;
    const from = shown.current;
    if (!el || from === at) return;
    drag.current = null;
    if (Math.abs(at - from) === 1) {
      now.current.onMove();
      rest(el, from);
      glide(el, at, timer, () => now.current.onStill());
    } else {
      rest(el, at);
      window.clearTimeout(timer.current);
      now.current.onStill();
    }
    shown.current = at;
  }, [at]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let wheel = NO_WHEEL;
    let clicksFrom = 0;

    /** The row goes to a page, and the deck hears of it when it is another one. */
    const goTo = (position: number) => {
      const { count, onStep } = now.current;
      const to = Math.min(count - 1, Math.max(0, position));
      const turned = to !== shown.current;
      shown.current = to;
      glide(el, to, timer, () => {
        // The deck did not take it (the workout ended meanwhile): it is the one that knows.
        if (shown.current !== now.current.at) {
          shown.current = now.current.at;
          rest(el, shown.current);
        }
        now.current.onStill();
      });
      if (turned) onStep(to);
    };

    const end = (time: number | null) => {
      const d = drag.current;
      drag.current = null;
      if (!d || d.from === null) return;
      clicksFrom = Date.now();
      const step = time === null ? 0 : swipeStep(d.dx, el.clientWidth, endSpeed(d.samples, d.dx, time));
      goTo(shown.current + step);
    };

    const onDown = (event: PointerEvent) => {
      // A mouse selects text and presses buttons, as it always did here.
      if (event.pointerType === "mouse") return;
      if (drag.current) return end(null); // a second finger: no swipe any more
      rest(el, shown.current);
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: null, dx: 0, samples: [[event.timeStamp, 0]] };
    };
    const onPointerMove = (event: PointerEvent) => {
      const d = drag.current;
      if (!d || event.pointerId !== d.id) return;
      const dx = event.clientX - d.x;
      if (d.from === null) {
        const axis = swipeAxis(dx, event.clientY - d.y);
        if (axis === "y") drag.current = null;
        if (axis !== "x") return;
        // From where it was decided: a busy phone may tell of a quick finger only once.
        d.from = Math.sign(dx) * DECIDE_PX;
        try {
          // What the finger is on may be redrawn: the gesture stays with the row.
          el.setPointerCapture(d.id);
        } catch {
          /* it is gone already: its end arrives all the same */
        }
        now.current.onMove();
      }
      const { count } = now.current;
      d.dx = followed(dx - d.from, el.clientWidth, { first: shown.current === 0, last: shown.current === count - 1 });
      d.samples = sampled(d.samples, [event.timeStamp, d.dx]);
      el.style.setProperty("--dx", `${d.dx}px`);
    };
    const onUp = (event: PointerEvent) => {
      onPointerMove(event); // the last bit of the way
      if (event.pointerId === drag.current?.id) end(event.timeStamp);
    };
    const onCancel = (event: PointerEvent) => {
      if (event.pointerId === drag.current?.id) end(null);
    };
    // Without this iOS scrolls the text along with the page, or drops the next tap.
    const onTouchMove = (event: TouchEvent) => {
      if (drag.current && drag.current.from !== null && event.cancelable) event.preventDefault();
    };
    // The last finger is up and nobody said so.
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length === 0) end(event.type === "touchend" ? event.timeStamp : null);
    };
    const onClick = (event: MouseEvent) => {
      if (Date.now() - clicksFrom > OWN_CLICK_MS) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const onWheel = (event: WheelEvent) => {
      const unit = event.deltaMode === 1 ? LINE_PX : 1;
      const turn = wheelStep(wheel, event.deltaX * unit, event.deltaY * unit, event.timeStamp);
      wheel = turn.state;
      if (turn.mine) event.preventDefault(); // else the browser goes a page back
      if (!turn.step || drag.current) return;
      now.current.onMove();
      rest(el, shown.current);
      goTo(shown.current + turn.step);
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") end(null);
    };

    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd);
    el.addEventListener("touchcancel", onTouchEnd);
    el.addEventListener("click", onClick, true);
    el.addEventListener("wheel", onWheel, { passive: false });
    document.addEventListener("visibilitychange", onHidden);
    // Turning the phone.
    let width = el.clientWidth;
    const turned = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      end(null);
    });
    turned?.observe(el);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      el.removeEventListener("click", onClick, true);
      el.removeEventListener("wheel", onWheel);
      document.removeEventListener("visibilitychange", onHidden);
      turned?.disconnect();
    };
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return ref;
}

/** The page lies in its place now: a move that was still going is over. */
function rest(el: HTMLElement, position: number) {
  const moving = el.hasAttribute(MOVING);
  el.removeAttribute(MOVING);
  el.style.setProperty("--at", String(position));
  el.style.setProperty("--dx", "0px");
  // Measured, so that the next move begins here and not where this one was.
  if (moving) void el.offsetWidth;
}

/** The pages go to their places from where they are. */
function glide(el: HTMLElement, position: number, timer: RefObject<number>, done: () => void) {
  void el.offsetWidth;
  el.setAttribute(MOVING, "");
  el.style.setProperty("--at", String(position));
  el.style.setProperty("--dx", "0px");
  window.clearTimeout(timer.current);
  timer.current = window.setTimeout(() => {
    el.removeAttribute(MOVING);
    done();
  }, MOVE_MS + 20);
}
