"use client";

/**
 * Signing in without leaving the public page: the same form and the same
 * server action as /login. From the top on a phone, so that the keyboard
 * covers nothing; under the pill on a computer. Loaded when it is needed.
 */
import { useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import SignInForm from "@/components/sign-in/sign-in-form";
import type { Lang } from "@/lib/i18n";
import styles from "./sign-in-panel.module.css";

export interface SignInWords {
  title: string;
  text: string;
  notYet: string;
  book: string;
  bookHref: string;
  close: string;
}

export default function SignInPanel({ lang, words, onClose }: { lang: Lang; words: SignInWords; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  // The browser's own dialog: the focus stays inside, Esc closes it, and it goes back to the pill.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>("input[name=identifier]")?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.panel}
      aria-labelledby="twa-panel-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      data-twa-panel
    >
      <div className={styles.body}>
        <button type="button" onClick={onClose} aria-label={words.close} className={styles.close}>
          <X aria-hidden strokeWidth={2.4} />
        </button>
        <h2 id="twa-panel-title">{words.title}</h2>
        <p>{words.text}</p>
        <SignInForm lang={lang} />
        <p className={styles.notYet}>
          {words.notYet}{" "}
          <Link href={words.bookHref} onClick={onClose}>
            {words.book}
          </Link>
        </p>
      </div>
    </dialog>
  );
}
