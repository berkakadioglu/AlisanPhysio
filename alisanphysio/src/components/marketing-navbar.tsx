"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, Moon, Sun, X } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { useI18n } from "@/app/i18n-provider";
import { useLanguageChoice } from "@/app/language-toggle";
import { toggleTheme } from "@/app/theme-toggle";
import BrandMark from "@/components/brand-mark";
import styles from "@/components/home/site.module.css";

export interface HeaderLink {
  href: string;
  label: string;
}

const MENU_ID = "site-menu";

/**
 * The header of the live public pages (/demo has its own). Up to 980 px the
 * links, language, theme and sign-in move into a menu under the header; the
 * booking button always stays next to it.
 */
export default function MarketingNavbar({
  navLabel,
  links,
  portal,
  book,
  themeText,
}: {
  navLabel: string;
  links: HeaderLink[];
  /** "Log in", or where the signed-in visitor belongs. */
  portal: HeaderLink;
  book: HeaderLink;
  themeText: string;
}) {
  const { t } = useI18n();
  const { lang, pending, choose } = useLanguageChoice();
  const [open, setOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const other = lang === "en" ? "tr" : "en";
  const close = () => setOpen(false);

  // Not a dialog: the page stays usable. Escape or a tap outside closes it.
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      menuButtonRef.current?.focus();
    }
    function onPointer(event: PointerEvent) {
      if (!headerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <header ref={headerRef} className={styles.header}>
      <div className={styles.bar}>
        <Link href="/" className={styles.brand} onClick={close}>
          <BrandMark size={36} radius={128} />
          {BRAND.name}
        </Link>
        <nav className={styles.links} aria-label={navLabel}>
          {links.map((link) => (
            <Link key={link.href} href={link.href}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className={styles.tools}>
          <button type="button" onClick={() => choose(other)} disabled={pending}>
            {other.toUpperCase()}
            <span className="sr-only" lang={other}>
              {" "}
              {t(`lang.${other}`)}
            </span>
          </button>
          <button type="button" onClick={toggleTheme} aria-label={t("theme.toggle")} title={t("theme.toggle")}>
            {/* CSS picks the icon from the page's real theme. */}
            <Moon className="dark:hidden" aria-hidden />
            <Sun className="hidden dark:block" aria-hidden />
          </button>
          <Link href={portal.href}>{portal.label}</Link>
        </div>
        <Link href={book.href} className={styles.book} onClick={close}>
          {book.label}
        </Link>
        <button
          ref={menuButtonRef}
          type="button"
          className={styles.menuButton}
          aria-label={t("nav.menu")}
          aria-expanded={open}
          aria-controls={MENU_ID}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X aria-hidden /> : <Menu aria-hidden />}
        </button>
      </div>
      <div id={MENU_ID} className={styles.menu} hidden={!open}>
        <nav aria-label={navLabel}>
          {links.map((link) => (
            <Link key={link.href} href={link.href} onClick={close}>
              {link.label}
            </Link>
          ))}
        </nav>
        <button
          type="button"
          lang={other}
          disabled={pending}
          onClick={() => {
            choose(other);
            close();
          }}
        >
          {t(`lang.${other}`)}
        </button>
        <button type="button" onClick={toggleTheme}>
          {themeText}
        </button>
        <Link href={portal.href} onClick={close}>
          {portal.label}
        </Link>
      </div>
    </header>
  );
}
