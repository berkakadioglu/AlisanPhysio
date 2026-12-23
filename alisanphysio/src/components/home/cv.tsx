"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import styles from "./home.module.css";

/**
 * "Full CV": open on wide screens, closed on phones. The server cannot know
 * the width, so it sends the CV closed and the stylesheet already shows it on
 * a wide screen (.cv without data-ready); here it is then really opened, in
 * place. Nothing on the page moves, and without scripts it works as it is.
 */
export default function Cv({ label, children }: { label: string; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);

  useLayoutEffect(() => {
    const node = details.current;
    if (!node || node.dataset.ready !== undefined) return;
    if (window.matchMedia("(min-width: 641px)").matches) node.open = true;
    node.dataset.ready = "";
  }, []);

  return (
    <details ref={details} className={styles.cv}>
      <summary>{label}</summary>
      {children}
    </details>
  );
}
