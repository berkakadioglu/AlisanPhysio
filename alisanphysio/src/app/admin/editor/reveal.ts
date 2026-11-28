"use client";

import { useEffect, type RefObject } from "react";

/** Space kept between a revealed field and the edge of what is visible. */
const MARGIN = 12;

/**
 * Scroll the page just enough that `group` (a field plus its inline actions)
 * is inside the VISIBLE viewport, which on an iPad shrinks when the on-screen
 * keyboard is up (window.visualViewport). A group taller than what is visible
 * puts the focused field at the top instead, so the caret is never hidden.
 */
export function revealInViewport(group: Element, focused?: Element | null): void {
  if (typeof window === "undefined") return;
  const vv = window.visualViewport;
  const top = vv ? vv.offsetTop : 0;
  const height = vv ? vv.height : window.innerHeight;
  const box = group.getBoundingClientRect();
  let delta = 0;
  if (box.height > height - 2 * MARGIN) {
    delta = (focused ?? group).getBoundingClientRect().top - (top + MARGIN);
  } else if (box.bottom > top + height - MARGIN) {
    delta = box.bottom - (top + height - MARGIN);
  } else if (box.top < top + MARGIN) {
    delta = box.top - (top + MARGIN);
  }
  if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "auto" });
}

const isTextField = (el: Element | null): el is HTMLElement =>
  el instanceof HTMLElement &&
  (el.tagName === "TEXTAREA" ||
    (el.tagName === "INPUT" && !["button", "checkbox", "radio", "submit"].includes((el as HTMLInputElement).type)) ||
    el.isContentEditable);

/** The nearest `[data-row-reveal]` group around a field (or the field itself). */
export function revealGroupOf(el: Element): Element {
  return el.closest("[data-row-reveal]") ?? el;
}

/**
 * While a text field inside `root` has focus, keep it and its inline actions
 * visible: right away, once the keyboard has slid in, and whenever the visible
 * viewport changes size (keyboard shown, hidden, or its bar toggled).
 */
export function useRevealOnFocus(root: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const el = root.current;
    if (!el || !active) return;
    let timer = 0;
    let field: HTMLElement | null = null;
    const reveal = () => {
      if (field && el.contains(field)) revealInViewport(revealGroupOf(field), field);
    };
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as Element | null;
      if (!isTextField(target)) return;
      field = target;
      reveal();
      window.clearTimeout(timer);
      timer = window.setTimeout(reveal, 350);
    };
    const onFocusOut = () => {
      window.clearTimeout(timer);
      field = null;
    };
    const vv = window.visualViewport;
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);
    vv?.addEventListener("resize", reveal);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
      vv?.removeEventListener("resize", reveal);
    };
  }, [root, active]);
}
