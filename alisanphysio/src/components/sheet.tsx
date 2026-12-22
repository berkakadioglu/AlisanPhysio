"use client";

/**
 * A sheet from the bottom of the phone (a centred card from tablet width up)
 * on the browser's own <dialog>: it keeps the focus inside, closes with Esc
 * and gives the focus back. A tap beside it closes it too.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export default function Sheet({
  title,
  closeLabel,
  onClose,
  children,
  lead,
  below,
  step,
  keepOpen = false,
}: {
  title: ReactNode;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  /** Beside the title (Alişan's avatar). */
  lead?: ReactNode;
  /** Under the title: a line, or a small link. */
  below?: ReactNode;
  /** The sheet shows something else now: its new title is read. */
  step?: string;
  /** A form or a password shown once: a tap beside it does not close it. */
  keepOpen?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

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
      aria-labelledby="twa-sheet-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current && !keepOpen) onClose();
      }}
      className="twa-sheet"
      data-twa-sheet
    >
      <div className="twa-sheet__body">
        <div className="mb-3.5 flex items-start gap-3.5">
          {lead}
          <div className="min-w-0 flex-1">
            <h2
              ref={titleRef}
              id="twa-sheet-title"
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
            className="-mr-2.5 -mt-2.5 grid size-11 flex-none place-items-center rounded-full text-foreground focus-visible:outline-2 focus-visible:outline-brand"
          >
            <X aria-hidden strokeWidth={2.4} className="size-[22px]" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** The sheet's full-width buttons. */
export const SHEET_BUTTON =
  "flex min-h-[54px] w-full items-center justify-center rounded-2xl px-4 text-[17px] font-bold transition active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-reduce:transform-none";
export const SHEET_BUTTON_MAIN = `${SHEET_BUTTON} bg-brand-solid text-brand-solid-fg`;
export const SHEET_BUTTON_QUIET = `${SHEET_BUTTON} bg-pill text-foreground`;
