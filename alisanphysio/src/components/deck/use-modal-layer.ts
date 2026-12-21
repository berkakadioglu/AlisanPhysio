"use client";

import { useEffect, type RefObject } from "react";

/**
 * While the layer is open, it is the only thing on the page: everything beside
 * it (up to <body>) can't be reached, the page behind does not scroll, and the
 * focus moves in and later back to where it was.
 */
export function useModalLayer(ref: RefObject<HTMLElement | null>, open: boolean): void {
  useEffect(() => {
    const layer = ref.current;
    if (!open || !layer) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const others: HTMLElement[] = [];
    for (let el: HTMLElement = layer; el !== document.body && el.parentElement; el = el.parentElement) {
      for (const other of el.parentElement.children) {
        if (other !== el && other instanceof HTMLElement && !other.inert && !/^(SCRIPT|STYLE|LINK)$/.test(other.tagName)) {
          other.setAttribute("inert", "");
          others.push(other);
        }
      }
    }
    const page = document.documentElement;
    const overflow = page.style.overflow;
    page.style.overflow = "hidden";
    layer.focus({ preventScroll: true });
    return () => {
      for (const other of others) other.removeAttribute("inert");
      page.style.overflow = overflow;
      before?.focus({ preventScroll: true });
    };
  }, [ref, open]);
}
