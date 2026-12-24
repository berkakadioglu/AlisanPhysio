"use client";

/**
 * The menu of the public pages on a phone or a tablet, over the whole screen:
 * the program first (for staff: their area, and what waits there), the four
 * sections, then booking (visitors), WhatsApp or staff's own program, the theme
 * and signing out.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronRight, Dumbbell, Moon, Sun, X } from "lucide-react";
import { useI18n } from "@/app/i18n-provider";
import { toggleTheme } from "@/app/theme-toggle";
import WhatsAppIcon from "@/components/whatsapp-icon";
import { coachWhatsAppUrl } from "@/lib/brand";
import styles from "./phone-menu.module.css";
import { useSiteProgram, type OwnProgram } from "./use-site-program";

// Only for whoever is signed in: it brings the phone's waiting list along.
const SignOutForm = dynamic(() => import("@/components/workout/sign-out-form"), { ssr: false });

export interface MenuLink {
  href: string;
  /** In the header. */
  label: string;
  /** In here. */
  title: string;
  line: string;
}

/** Whom the menu is for; `own` is null while nothing is written for the client. */
export type MenuViewer =
  | { kind: "visitor" }
  /** `waits`: "6 to write for January, 2 new pain reports". */
  | { kind: "staff"; waits: string; ownProgram: boolean }
  | { kind: "client"; id: string; own: OwnProgram | null; forget: readonly string[] };

export interface MenuWords {
  label: string;
  question: string;
  open: string;
  signedIn: string;
  staff: string;
  ownProgram: string;
  whatsApp: string;
  theme: string;
}

export default function PhoneMenu({
  brand,
  language,
  words,
  links,
  viewer,
  book,
  onSignIn,
  onClose,
}: {
  brand: ReactNode;
  language: ReactNode;
  words: MenuWords;
  links: MenuLink[];
  viewer: MenuViewer;
  book: { href: string; label: string };
  onSignIn: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  onClose: () => void;
}) {
  const { lang, t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const whatsApp = coachWhatsAppUrl("");

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    // The menu itself, not its first link: nothing starts out marked.
    dialog.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={styles.menu}
      aria-label={words.label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      data-twa-menu
    >
      <div className={styles.top}>
        <Link href="/" onClick={onClose}>
          {brand}
        </Link>
        {language}
        <button type="button" onClick={onClose} aria-label={t("deck.close")}>
          <X aria-hidden strokeWidth={2.2} />
        </button>
      </div>

      {viewer.kind === "visitor" ? (
        <Link href="/login" prefetch={false} onClick={onSignIn} className={styles.card}>
          <Card small={words.question} large={words.open} />
        </Link>
      ) : viewer.kind === "staff" ? (
        <Link href="/admin" className={styles.card}>
          <Card small={viewer.waits} large={words.staff} />
        </Link>
      ) : viewer.own ? (
        <ProgramCard own={viewer.own} />
      ) : (
        <Link href="/dashboard" className={styles.card}>
          <Card small={words.signedIn} large={words.open} />
        </Link>
      )}

      <nav aria-label={words.label} className={styles.links}>
        {links.map((link) => (
          <Link key={link.href} href={link.href} onClick={onClose}>
            <b>{link.title}</b>
            <span>{link.line}</span>
          </Link>
        ))}
      </nav>

      <div className={styles.foot}>
        {viewer.kind === "visitor" && (
          <Link href={book.href} onClick={onClose} className={styles.book}>
            {book.label}
          </Link>
        )}
        {viewer.kind === "staff" && viewer.ownProgram && (
          <Link href="/dashboard" className={styles.whatsApp} data-twa-own-program>
            <Dumbbell aria-hidden strokeWidth={2.2} className="size-[22px]" />
            {words.ownProgram}
          </Link>
        )}
        {/* Staff have no need to write to Alişan here: they are him, or beside him. */}
        {whatsApp && viewer.kind !== "staff" && (
          <a href={whatsApp} target="_blank" rel="noopener noreferrer" className={styles.whatsApp}>
            <WhatsAppIcon className="size-[22px]" />
            {words.whatsApp}
          </a>
        )}
        <div className={styles.quiet}>
          <button type="button" onClick={toggleTheme}>
            <Moon className="dark:hidden" aria-hidden />
            <Sun className="hidden dark:block" aria-hidden />
            {words.theme}
          </button>
          {viewer.kind !== "visitor" && (
            <SignOutForm
              lang={lang}
              client={viewer.kind === "client" ? viewer.id : null}
              forget={viewer.kind === "client" ? viewer.forget : NOTHING}
              next="/"
              buttonClassName={styles.out}
            >
              {t("common.signOut")}
            </SignOutForm>
          )}
        </div>
      </div>
    </dialog>
  );
}

const NOTHING: readonly string[] = [];

function Card({ small, large }: { small: string; large: string }) {
  return (
    <>
      <span>
        {small}
        <b>{large}</b>
      </span>
      <ChevronRight aria-hidden strokeWidth={2.4} />
    </>
  );
}

function ProgramCard({ own }: { own: OwnProgram }) {
  const words = useSiteProgram(own);
  return (
    <Link href={words.href} className={styles.card} data-twa-open-program>
      <Card small={words.yours} large={words.part === null ? words.line : words.title} />
    </Link>
  );
}
