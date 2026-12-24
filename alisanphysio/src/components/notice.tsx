"use client";

/** Something was done: said once over the foot of the page, for a moment, with the way back. */
import { useEffect } from "react";
import styles from "./notice.module.css";

export interface NoticeText {
  /** Another number: another notice, with its own time. */
  n: number;
  text: string;
  undoLabel: string;
  undo: () => void;
}

/** The place stays on the page, so that a screen reader hears what comes into it. */
export default function Notice({ notice, ms, onGone }: { notice: NoticeText | null; ms: number; onGone: () => void }) {
  const n = notice?.n ?? 0;
  useEffect(() => {
    if (!n) return;
    const id = window.setTimeout(onGone, ms);
    return () => window.clearTimeout(id);
  }, [n, ms, onGone]);
  return (
    <div role="status" className={styles.place}>
      {notice && (
        <p key={n} data-twa-notice>
          {notice.text}
          <button
            type="button"
            onClick={() => {
              notice.undo();
              onGone();
            }}
          >
            {notice.undoLabel}
          </button>
        </p>
      )}
    </div>
  );
}
