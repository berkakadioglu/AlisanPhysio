"use client";

/**
 * The deck's pages side by side in a scroll-snap row: the browser does the
 * swipe, this keeps "the exercise on the screen" and the scroll position the
 * same. The exercise changes when a page crosses the middle, so the tiles and
 * the frame move together with the finger.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** No scroll event for this long, and a page lies still: the move is over. */
const SETTLED_MS = 90;
const NEAR_PX = 2;

export const prefersStill = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

export function usePager({
  at,
  count,
  onSwipe,
  onMoving,
}: {
  at: number;
  count: number;
  onSwipe: (position: number) => void;
  onMoving: (moving: boolean) => void;
}): { ref: RefObject<HTMLDivElement | null>; onScroll: () => void; onTouch: () => void } {
  const ref = useRef<HTMLDivElement>(null);
  /** The page the row shows, or is on its way to. */
  const shown = useRef(at);
  /** An arrow or a tile moves the row: the pages it passes are not chosen. */
  const guided = useRef(false);
  const width = useRef(0);
  const timer = useRef(0);

  const widthOf = (el: HTMLElement) => el.getBoundingClientRect().width;

  const place = useCallback((el: HTMLElement) => {
    width.current = widthOf(el);
    el.scrollTo({ left: shown.current * width.current, behavior: "instant" });
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    place(el);
    if (typeof ResizeObserver === "undefined") return;
    // Turning the phone keeps the exercise.
    const observer = new ResizeObserver(() => {
      if (Math.abs(widthOf(el) - width.current) > 0.5) place(el);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [place]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || shown.current === at) return;
    const next = Math.abs(at - shown.current) === 1;
    shown.current = at;
    guided.current = true;
    el.scrollTo({ left: at * widthOf(el), behavior: next && !prefersStill() ? "smooth" : "instant" });
  }, [at]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const w = widthOf(el);
    if (!w) return;
    if (Math.abs(w - width.current) > 0.5) return place(el);
    const near = Math.min(count - 1, Math.max(0, Math.round(el.scrollLeft / w)));
    const still = () => Math.abs(el.scrollLeft - Math.round(el.scrollLeft / w) * w) <= NEAR_PX;
    if (!still()) onMoving(true);
    if (!guided.current && near !== shown.current) {
      shown.current = near;
      onSwipe(near);
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!still()) return; // held by a finger; letting go scrolls on
      guided.current = false;
      onMoving(false);
    }, SETTLED_MS);
  }, [count, onSwipe, onMoving, place]);

  /** A finger on the row takes over from an arrow's move. */
  const onTouch = useCallback(() => {
    guided.current = false;
  }, []);

  return { ref, onScroll, onTouch };
}
