"use client";

/**
 * A sheet from the bottom of the phone (a centred card from tablet width up)
 * on the browser's own <dialog>: it keeps the focus inside, closes with Esc
 * and gives the focus back. A tap beside it closes it too. The title with the
 * X stays at the top, however long the sheet is, and so does `foot` at the
 * bottom; only what is between them scrolls.
 */
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { endSpeed, pullCloses, sampled, type Sample } from "@/lib/pager";

export default function Sheet({
  title,
  closeLabel,
  onClose,
  children,
  lead,
  below,
  under,
  foot,
  step,
  keepOpen = false,
  pull = false,
}: {
  title: ReactNode;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  /** Beside the title (Alişan's avatar). */
  lead?: ReactNode;
  /** Under the title: a line, or a small link. */
  below?: ReactNode;
  /** Under the head, from edge to edge; stays there too. */
  under?: ReactNode;
  /** Stays at the bottom. */
  foot?: ReactNode;
  /** The sheet shows something else now: its new title is read. */
  step?: string;
  /** A form or a password shown once: a tap beside it does not close it. */
  keepOpen?: boolean;
  /** On a phone the head can be pulled down to close it: for long sheets. */
  pull?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // Two can be open at once ("Hurts?" over the daily routine).
  const titleId = useId();
  usePull(ref, headRef, pull && !keepOpen, onClose);

  // Before React takes the dialog away: one that is closed too late gives the
  // focus back to nobody.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    // The title is read first; the close button does not start out marked.
    titleRef.current?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  useLayoutEffect(() => {
    if (step !== undefined) titleRef.current?.focus({ preventScroll: true });
  }, [step]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current && !keepOpen) onClose();
      }}
      className="twa-sheet"
      data-twa-pull={(pull && !keepOpen) || undefined}
      data-twa-sheet
    >
      <div ref={headRef} className="twa-sheet__head">
        {lead}
        <div className="min-w-0 flex-1">
          <h2
            ref={titleRef}
            id={titleId}
            tabIndex={-1}
            className="font-display text-[23px] font-extrabold leading-[1.12] tracking-[-0.015em] text-foreground outline-none [overflow-wrap:anywhere]"
          >
            {title}
          </h2>
          {below}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="-mr-3 -mt-3 grid size-12 flex-none place-items-center rounded-full text-foreground focus-visible:outline-2 focus-visible:outline-brand"
          data-twa-close
        >
          <X aria-hidden strokeWidth={2.4} className="size-[22px]" />
        </button>
      </div>
      {under}
      <div className="twa-sheet__body" data-twa-scroll>
        {children}
      </div>
      {foot != null && <div className="twa-sheet__foot">{foot}</div>}
    </dialog>
  );
}

/** The rest of the way after letting go; globals.css has the same time. */
const GO_MS = 200;

/** The head follows the finger down; far enough, or with a flick, the sheet goes. Pulling the text only scrolls it. */
function usePull(sheetRef: RefObject<HTMLDialogElement | null>, headRef: RefObject<HTMLElement | null>, on: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const sheet = sheetRef.current;
    const head = headRef.current;
    if (!on || !sheet || !head) return;
    let from: { id: number; y: number; samples: Sample[] } | null = null;
    let way = 0;
    let going = 0;
    const show = (y: string) => sheet.style.setProperty("--y", y);
    const onDown = (event: PointerEvent) => {
      const card = window.matchMedia("(min-width: 640px)").matches;
      if (from || going || card || (event.target as Element).closest("button, a")) return;
      from = { id: event.pointerId, y: event.clientY, samples: [[event.timeStamp, 0]] };
      way = 0;
      sheet.removeAttribute("data-twa-let-go");
      head.setPointerCapture(event.pointerId);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== from?.id) return;
      way = Math.max(0, event.clientY - from.y);
      from.samples = sampled(from.samples, [event.timeStamp, way]);
      show(`${way}px`);
    };
    const onEnd = (event: PointerEvent) => {
      if (event.pointerId !== from?.id) return;
      const closes = event.type === "pointerup" && pullCloses(way, endSpeed(from.samples, way, event.timeStamp));
      from = null;
      sheet.setAttribute("data-twa-let-go", "");
      show(closes ? "100%" : "0px");
      if (closes) going = window.setTimeout(() => closeRef.current(), window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : GO_MS);
    };
    const onTouchMove = (event: TouchEvent) => {
      if (from && event.cancelable) event.preventDefault();
    };
    head.addEventListener("pointerdown", onDown);
    head.addEventListener("pointermove", onMove);
    head.addEventListener("pointerup", onEnd);
    head.addEventListener("pointercancel", onEnd);
    head.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      window.clearTimeout(going);
      head.removeEventListener("pointerdown", onDown);
      head.removeEventListener("pointermove", onMove);
      head.removeEventListener("pointerup", onEnd);
      head.removeEventListener("pointercancel", onEnd);
      head.removeEventListener("touchmove", onTouchMove);
    };
  }, [sheetRef, headRef, on]);
}

/** The sheet's full-width buttons. */
export const SHEET_BUTTON =
  "flex min-h-[54px] w-full items-center justify-center rounded-2xl px-4 text-[17px] font-bold transition active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-reduce:transform-none";
export const SHEET_BUTTON_MAIN = `${SHEET_BUTTON} bg-brand-solid text-brand-solid-fg`;
export const SHEET_BUTTON_QUIET = `${SHEET_BUTTON} bg-pill text-foreground`;
