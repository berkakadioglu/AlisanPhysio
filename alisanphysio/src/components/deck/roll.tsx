"use client";

/** A word or number that rolls like a counter when it changes: up for more, down on undo. */
import { useState } from "react";
import styles from "./deck.module.css";

export default function Roll({ value, big, down = false }: { value: string; big: boolean; down?: boolean }) {
  const [pair, setPair] = useState<{ now: string; old: string | null }>({ now: value, old: null });
  if (pair.now !== value) setPair({ now: value, old: pair.now });
  return (
    <span className={`${styles.roll} ${big ? styles.big : ""}`} data-twa-down={down || undefined}>
      {pair.old !== null && (
        <span key={`old-${pair.old}-${pair.now}`} className={styles.rollOld}>
          {pair.old}
        </span>
      )}
      <span key={`now-${pair.now}`} className={pair.old !== null ? styles.rollNow : undefined}>
        {pair.now}
      </span>
    </span>
  );
}
