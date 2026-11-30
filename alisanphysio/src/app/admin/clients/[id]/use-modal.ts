"use client";

import { useEffect, useRef } from "react";

const FIRST_FIELD = 'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])';

/**
 * The client page's small dialogs (opened from the ⋯ menu): focus starts on
 * the first field and Escape closes. Returns the ref for the dialog panel.
 */
export function useModal(onClose: () => void) {
  const panelRef = useRef<HTMLDivElement>(null);
  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  });
  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>(FIRST_FIELD)?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      latest.current();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return panelRef;
}
