"use client";

/** A button with a small menu under it. Closed by Esc, a tap beside it, or a choice; it stays on the screen. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const MENU_ITEM =
  "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left text-[15.5px] font-semibold text-foreground transition hover:bg-pill focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";

export default function DeskMenu({
  label,
  name,
  className,
  buttonProps,
  onOpen,
  children,
}: {
  /** What the button shows. */
  label: ReactNode;
  /** The menu's name for a screen reader. */
  name: string;
  className?: string;
  buttonProps?: Record<`data-twa-${string}`, string | boolean | undefined> & { "aria-pressed"?: boolean; "aria-busy"?: boolean; "aria-label"?: string };
  onOpen?: () => void;
  /** A tap on one of its buttons closes it; a link to a page stays to be seen until that page is there. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  /** From a button in the right half of the screen it goes to the left. */
  const [toLeft, setToLeft] = useState(false);
  const place = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = menu.current;
    if (!open || !box) return;
    box.scrollIntoView({ block: "nearest" });
    const first = [...box.querySelectorAll<HTMLElement>("a, button")].find((el) => el.getClientRects().length > 0);
    first?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!place.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={place} className="relative flex">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        onClick={(event) => {
          const { left, width } = event.currentTarget.getBoundingClientRect();
          setToLeft(left + width / 2 > window.innerWidth / 2);
          if (!open) onOpen?.();
          setOpen(!open);
        }}
        className={className}
        {...buttonProps}
      >
        {label}
      </button>
      {open && (
        <div
          ref={menu}
          role="group"
          aria-label={name}
          className={`absolute top-full z-30 ${toLeft ? "right-0" : "left-0"} mt-1.5 max-h-[min(420px,70dvh)] w-max min-w-[236px] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-[18px] bg-surface p-1.5 shadow-lift`}
          onClick={(event) => {
            if (!(event.target as Element).closest("button, a[href^='mailto:']")) return;
            setOpen(false);
            button.current?.focus();
          }}
          data-twa-desk-menu
        >
          {children}
        </div>
      )}
    </div>
  );
}
