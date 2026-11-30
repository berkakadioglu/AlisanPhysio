"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";

/** Keeps a panel this far from the viewport edges. */
const EDGE = 16;

/** Items the arrow keys move between (menu-like panels), incl. wrapped Share / PDF triggers. */
const ITEM_SELECTOR = "[data-twa-pop-item]:not([disabled]), [data-twa-pop-wrap] button[aria-haspopup]:not([disabled])";

export interface PopoverHandle {
  close: (refocus?: boolean) => void;
  focusTrigger: () => void;
}

export interface PopoverApi {
  /** Close the panel; `refocus` puts focus back on the trigger. */
  close: (refocus?: boolean) => void;
}

const PopoverContext = createContext<PopoverApi>({ close: () => {} });

/** Inside a Popover's panel: close it (and put focus back on its trigger). */
export function usePopover(): PopoverApi {
  return useContext(PopoverContext);
}

/**
 * A button that opens a small panel under it (a disclosure: the button has
 * aria-expanded and controls the panel). Escape and an outside tap close it
 * and focus goes back to the button; Tab out of it closes it too. The panel
 * stays on screen at phone width (it shifts left or right, never past a 16 px
 * gutter). Arrow keys, Home and End move between `data-twa-pop-item`s.
 *
 * `keepMounted` keeps the panel's content mounted while it is closed (hidden),
 * for controls that own a dialog of their own (Share, PDF): their dialog
 * survives the panel closing, and taps inside that portalled dialog count as
 * inside the panel (React tree), so the panel stays put under it.
 */
export default function Popover({
  label,
  trigger,
  triggerClassName,
  panelClassName = "",
  width = 300,
  keepMounted = false,
  panelLabel,
  panelLabelledBy,
  onOpenChange,
  handleRef,
  children,
}: {
  /** aria-label of the trigger (icon-only triggers). */
  label?: string;
  trigger: ReactNode;
  triggerClassName: string;
  panelClassName?: string;
  /** Preferred panel width in px (narrower on small screens). */
  width?: number;
  keepMounted?: boolean;
  panelLabel?: string;
  panelLabelledBy?: string;
  onOpenChange?: (open: boolean) => void;
  handleRef?: Ref<PopoverHandle>;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ left: number; width: number }>({ left: 0, width });
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  /** Set by a pointerdown anywhere in this React tree (portals included). */
  const inside = useRef(false);
  const panelId = useId();
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  const close = useCallback((refocus = false) => {
    setOpen(false);
    onOpenChangeRef.current?.(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  useImperativeHandle(handleRef, () => ({ close, focusTrigger: () => triggerRef.current?.focus() }), [close]);
  const api = useMemo<PopoverApi>(() => ({ close }), [close]);

  function openPanel() {
    const rect = triggerRef.current?.getBoundingClientRect();
    const viewport = window.innerWidth;
    const w = Math.min(width, viewport - EDGE * 2);
    let left = rect ? rect.left : EDGE;
    if (left + w > viewport - EDGE) left = (rect ? rect.right : viewport - EDGE) - w;
    if (left < EDGE) left = EDGE;
    const box = containerRef.current?.getBoundingClientRect();
    setPlace({ left: left - (box ? box.left : 0), width: w });
    inside.current = false;
    setOpen(true);
    onOpenChangeRef.current?.(true);
  }

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    (panel?.querySelector<HTMLElement>(ITEM_SELECTOR) ?? panel)?.focus();
    function onPointerDown() {
      if (inside.current) {
        inside.current = false;
        return;
      }
      close(false);
      // Focus back on the trigger unless the tap put it somewhere else.
      window.setTimeout(() => {
        const active = document.activeElement;
        if (!active || active === document.body) triggerRef.current?.focus();
      }, 0);
    }
    function onKey(e: KeyboardEvent) {
      // Fallback for a key pressed while focus is nowhere (the panel handles its own).
      const active = document.activeElement;
      if (e.key === "Escape" && !e.defaultPrevented && (!active || active === document.body)) close(true);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (!open) return;
    if (e.key === "Escape") {
      if (e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    const panel = panelRef.current;
    // Only keys pressed in this panel's own DOM (not in a dialog it opened).
    if (!panel || !(e.target instanceof Node) || !panel.contains(e.target)) return;
    const items = [...panel.querySelectorAll<HTMLElement>(ITEM_SELECTOR)].filter((el) => el.getClientRects().length > 0);
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    let next: HTMLElement | undefined;
    if (e.key === "ArrowDown") next = items[(index + 1) % items.length];
    else if (e.key === "ArrowUp") next = items[(index - 1 + items.length) % items.length];
    else if (e.key === "Home") next = items[0];
    else if (e.key === "End") next = items[items.length - 1];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  }

  function onBlur(e: React.FocusEvent<HTMLDivElement>) {
    if (!open) return;
    const next = e.relatedTarget;
    if (!(next instanceof Element)) return;
    if (containerRef.current?.contains(next)) return;
    // Focus moving into a dialog this panel opened (Share): keep the panel.
    if (next.closest('[aria-modal="true"]')) return;
    close(false);
  }

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex ${open ? "z-40" : ""}`}
      onPointerDownCapture={() => {
        inside.current = true;
      }}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={label}
        title={label}
        onClick={() => (open ? close(false) : openPanel())}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {(open || keepMounted) && (
        <div
          ref={panelRef}
          id={panelId}
          role="group"
          aria-label={panelLabelledBy ? undefined : panelLabel ?? label}
          aria-labelledby={panelLabelledBy}
          tabIndex={-1}
          hidden={!open}
          style={{ left: place.left, width: place.width }}
          className={`absolute top-full z-40 mt-1.5 rounded-2xl border border-border bg-surface p-2 shadow-lift outline-none ${panelClassName}`}
        >
          <PopoverContext value={api}>{children}</PopoverContext>
        </div>
      )}
    </div>
  );
}

const popItemBase =
  "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[15px] font-semibold transition focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50";

/** A menu row: a real button or link, 44 px or taller, full width. */
export const popItemClass = `${popItemBase} text-foreground hover:bg-pill focus-visible:bg-pill`;

/** The destructive menu row (red, danger tokens). */
export const popDangerItemClass = `${popItemBase} text-danger hover:bg-danger-tint focus-visible:bg-danger-tint`;

/** The hairline between menu groups. */
export function PopDivider() {
  return <div role="separator" className="mx-1 my-1 h-px bg-border" />;
}
