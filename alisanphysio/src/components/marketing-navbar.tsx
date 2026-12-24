"use client";

import { useEffect, useRef, useState, type ComponentType, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dumbbell, Menu, Moon, Sun } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { useI18n } from "@/app/i18n-provider";
import { useLanguageChoice } from "@/app/language-toggle";
import { toggleTheme } from "@/app/theme-toggle";
import BrandMark from "@/components/brand-mark";
import PhoneMenu, { type MenuLink, type MenuViewer, type MenuWords } from "@/components/site/phone-menu";
import type { SignInWords } from "@/components/site/sign-in-panel";
import styles from "@/components/home/site.module.css";

const loadPanel = () => import("@/components/site/sign-in-panel");
type Panel = Awaited<ReturnType<typeof loadPanel>>["default"];

/**
 * The header of the live public pages (/demo has its own). The khaki pill is
 * the clients' door and always there: signed out it opens the sign-in panel
 * (without the page's script it is a link to /login), signed in it leads to
 * their program. Up to 980 px the links, language and theme move into a menu
 * over the whole screen.
 */
export default function MarketingNavbar({
  navLabel,
  links,
  viewer,
  portal,
  book,
  menuWords,
  signInWords,
}: {
  navLabel: string;
  links: MenuLink[];
  viewer: MenuViewer;
  /** The pill: its words, where it leads and who is signed in. */
  portal: { href: string; label: string; initials: string | null };
  book: { href: string; label: string; long: string };
  menuWords: MenuWords;
  signInWords: Omit<SignInWords, "close">;
}) {
  const { t } = useI18n();
  const { lang, pending, choose } = useLanguageChoice();
  const [menu, setMenu] = useState(false);
  const [Panel, setPanel] = useState<ComponentType<Parameters<Panel>[0]> | null>(null);
  const [opening, setOpening] = useState(false);
  const pillRef = useRef<HTMLAnchorElement>(null);
  const here = useSectionOnScreen(links);
  const other = lang === "en" ? "tr" : "en";
  const visitor = viewer.kind === "visitor";

  function openPanel(event: MouseEvent<HTMLAnchorElement>) {
    // A new tab was asked for: that is the sign-in page.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (opening) return;
    setMenu(false);
    setOpening(true);
    const { href } = event.currentTarget;
    loadPanel()
      .then((panel) => {
        // It goes back to the pill when the panel closes, also when it was opened from the menu.
        pillRef.current?.focus({ preventScroll: true });
        setPanel(() => panel.default);
      })
      .catch(() => window.location.assign(href))
      .finally(() => setOpening(false));
  }
  // On its way before the finger is up again.
  const soon = () => void loadPanel().catch(() => {});

  const brand = (
    <>
      <BrandMark size={36} radius={128} />
      <span>{BRAND.name}</span>
    </>
  );
  const language = (
    <button type="button" onClick={() => choose(other)} disabled={pending}>
      {other.toUpperCase()}
      <span className="sr-only" lang={other}>
        {" "}
        {t(`lang.${other}`)}
      </span>
    </button>
  );
  const pill = (
    <>
      {portal.initials ? <i aria-hidden>{portal.initials}</i> : <Dumbbell aria-hidden strokeWidth={2.4} />}
      {portal.label}
    </>
  );

  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Link href="/" className={styles.brand}>
          {brand}
        </Link>
        <nav className={styles.links} aria-label={navLabel}>
          {links.map((link) => (
            <Link key={link.href} href={link.href} aria-current={here === link.href ? "location" : undefined}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className={styles.tools}>
          {language}
          <button type="button" onClick={toggleTheme} aria-label={t("theme.toggle")} title={t("theme.toggle")}>
            {/* CSS picks the icon from the page's real theme. */}
            <Moon className="dark:hidden" aria-hidden />
            <Sun className="hidden dark:block" aria-hidden />
          </button>
        </div>
        {visitor ? (
          <Link
            ref={pillRef}
            href={portal.href}
            prefetch={false}
            className={styles.pill}
            aria-haspopup="dialog"
            aria-busy={opening || undefined}
            onPointerEnter={soon}
            onPointerDown={soon}
            onFocus={soon}
            onClick={openPanel}
            data-twa-pill
          >
            {pill}
          </Link>
        ) : (
          <Link href={portal.href} className={styles.pill} data-twa-pill>
            {pill}
          </Link>
        )}
        {visitor && (
          <Link href={book.href} className={styles.book}>
            {book.label}
          </Link>
        )}
        <button
          type="button"
          className={styles.menuButton}
          aria-label={t("nav.menu")}
          aria-haspopup="dialog"
          onClick={(event) => {
            // Safari gives a tapped button no focus, and the menu would have none to give back.
            event.currentTarget.focus({ preventScroll: true });
            setMenu(true);
          }}
        >
          <Menu aria-hidden />
        </button>
      </div>
      {menu && (
        <PhoneMenu
          brand={brand}
          language={language}
          words={menuWords}
          links={links}
          viewer={viewer}
          book={{ href: book.href, label: book.long }}
          onSignIn={openPanel}
          onClose={() => setMenu(false)}
        />
      )}
      {Panel && <Panel lang={lang} words={{ ...signInWords, close: t("deck.close") }} onClose={() => setPanel(null)} />}
    </header>
  );
}

/** The home page's section that is on the screen, as its link; null above the first one and on every other page. */
function useSectionOnScreen(links: readonly MenuLink[]): string | null {
  const home = usePathname() === "/";
  const [here, setHere] = useState<string | null>(null);
  const known = useRef(links);
  useEffect(() => {
    known.current = links;
  }, [links]);

  useEffect(() => {
    if (!home) return;
    let request = 0;
    const look = () => {
      request = 0;
      const line = window.innerHeight * 0.4;
      const passed = known.current.filter(({ href }) => (document.getElementById(href.split("#")[1])?.getBoundingClientRect().top ?? Infinity) < line);
      setHere(passed.at(-1)?.href ?? null);
    };
    const later = () => {
      request ||= requestAnimationFrame(look);
    };
    later();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(request);
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
    };
  }, [home]);

  return home ? here : null;
}
