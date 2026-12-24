"use client";

/** The khaki strip under the header: a signed-in client's program first. It has one height, whatever it says. */
import Link from "next/link";
import Figure from "@/components/home/figure";
import styles from "./program-strip.module.css";
import { useSiteProgram, type OwnProgram } from "./use-site-program";

const FRAME = { width: 330, height: 384, below: 12 };

export default function ProgramStrip({ own }: { own: OwnProgram }) {
  const words = useSiteProgram(own);
  return (
    <div className={styles.strip} data-twa-strip>
      <div className={styles.in}>
        <div className={styles.figure}>
          <Figure move="lunge" at={0.85} frame={FRAME} />
        </div>
        <div className={styles.words}>
          <p className={styles.title}>{words.title}</p>
          <p className={styles.line}>{words.line}</p>
          {words.part !== null && (
            <u aria-hidden>
              <i style={{ width: `${words.part * 100}%` }} />
            </u>
          )}
        </div>
        <Link href={words.href} className={styles.open} data-twa-open-program>
          {words.action}
        </Link>
      </div>
    </div>
  );
}

/** The big button of the hero and of the last section: the same program, the same day. */
export function ProgramButton({ own, className }: { own: OwnProgram; className: string }) {
  const words = useSiteProgram(own);
  return (
    <Link href={words.href} className={`${className} ${styles.button}`} data-twa-open-program>
      <span>{words.button}</span>
    </Link>
  );
}
