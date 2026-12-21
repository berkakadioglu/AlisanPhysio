import type { ReactNode } from "react";
import type { Lang } from "@/lib/i18n";
import type { PictureWords } from "@/lib/share-picture";
import MonthPicture from "./month-picture";
import styles from "./sign-in.module.css";

/** The frame around signing in: the picture on top, a heading, and what follows. */
export default function SignInScreen({
  lang,
  words,
  title,
  lead,
  tools,
  children,
}: {
  lang: Lang;
  words: PictureWords;
  title: string;
  lead: ReactNode;
  tools?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main lang={lang} className={styles.page}>
      <div className={styles.card}>
        <MonthPicture words={words} />
        <div className={styles.body}>
          <h1>{title}</h1>
          <p className={styles.lead}>{lead}</p>
          {children}
        </div>
      </div>
      {tools && <div className={styles.tools}>{tools}</div>}
    </main>
  );
}
