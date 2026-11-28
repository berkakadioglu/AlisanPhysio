"use client";

/**
 * The full-screen workout dialog's modal behaviour, for as long as it is
 * mounted:
 * - the page behind can't scroll (iOS-safe: the body is pinned with
 *   position: fixed at its scroll offset) and is restored EXACTLY on close
 *   (the previous inline styles and the scroll position);
 * - everything else on the page is `inert` (no focus, no taps, hidden from
 *   screen readers), restored on close;
 * - focus moves into the dialog, and Tab / Shift+Tab cycle inside the top
 *   layer (an open sheet, else the dialog);
 * - Escape calls `onEscape` (the dialog decides: close a sheet or ask to leave).
 */
import { useEffect, useRef, type RefObject } from "react";

/** The open sheet inside the dialog (Tab stays inside it while it is open). */
export const SHEET_SELECTOR = "[data-twa-workout-sheet]";

const FOCUSABLE =
  'a[href], button:not([disabled]), iframe, input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function focusablesIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
}

function lockScroll(): () => void {
  const { body, documentElement: html } = document;
  const x = window.scrollX;
  const y = window.scrollY;
  const scrollbar = window.innerWidth - html.clientWidth;
  const saved = {
    position: body.style.position,
    top: body.style.top,
    left: body.style.left,
    right: body.style.right,
    width: body.style.width,
    overflow: body.style.overflow,
    paddingRight: body.style.paddingRight,
    htmlOverflow: html.style.overflow,
  };
  body.style.position = "fixed";
  body.style.top = `-${y}px`;
  body.style.left = "0";
  body.style.right = "0";
  body.style.width = "100%";
  body.style.overflow = "hidden";
  // Desktop: keep the page behind from jumping sideways when its scrollbar goes away.
  if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
  html.style.overflow = "hidden";
  return () => {
    body.style.position = saved.position;
    body.style.top = saved.top;
    body.style.left = saved.left;
    body.style.right = saved.right;
    body.style.width = saved.width;
    body.style.overflow = saved.overflow;
    body.style.paddingRight = saved.paddingRight;
    html.style.overflow = saved.htmlOverflow;
    window.scrollTo({ left: x, top: y, behavior: "instant" });
  };
}

/** Make every other child of <body> inert; returns the undo (only for the ones changed here). */
function inertOthers(keep: Element): () => void {
  const changed: HTMLElement[] = [];
  for (const el of Array.from(document.body.children)) {
    if (el === keep || !(el instanceof HTMLElement) || el.inert || el.tagName === "SCRIPT") continue;
    el.inert = true;
    changed.push(el);
  }
  return () => {
    for (const el of changed) el.inert = false;
  };
}

export function useModal({
  rootRef,
  panelRef,
  onEscape,
}: {
  /** The portalled overlay element (a direct child of <body>). */
  rootRef: RefObject<HTMLElement | null>;
  /** The dialog itself (role="dialog", tabIndex -1). */
  panelRef: RefObject<HTMLElement | null>;
  onEscape: () => void;
}) {
  const escapeRef = useRef(onEscape);
  useEffect(() => {
    escapeRef.current = onEscape;
  });

  useEffect(() => {
    const root = rootRef.current;
    const panel = panelRef.current;
    if (!root || !panel) return;
    const unlockScroll = lockScroll();
    const restoreInert = inertOthers(root);
    panel.focus({ preventScroll: true });

    function onKeyDown(event: KeyboardEvent) {
      const dialog = panelRef.current;
      if (!dialog) return;
      if (event.key === "Escape") {
        event.preventDefault();
        escapeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const layer = dialog.querySelector<HTMLElement>(SHEET_SELECTOR) ?? dialog;
      const items = focusablesIn(layer);
      const active = document.activeElement;
      if (items.length === 0) {
        event.preventDefault();
        layer.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const inside = active instanceof Node && layer.contains(active);
      if (event.shiftKey) {
        if (!inside || active === first || active === layer) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      restoreInert();
      unlockScroll();
    };
  }, [rootRef, panelRef]);
}
