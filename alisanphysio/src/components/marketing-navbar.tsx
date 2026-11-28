"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Lang } from "@/lib/i18n";
import { MARKETING, marketingText } from "@/lib/marketing-content";
import LanguageToggle from "@/app/language-toggle";
import ThemeToggle from "@/app/theme-toggle";
import MobileNav, { type MobileNavLink } from "@/components/mobile-nav";

export default function MarketingNavbar({
  lang,
  portalHref,
  portalLabel,
}: {
  lang: Lang;
  portalHref: string;
  portalLabel: string;
}) {
  const [scrolled, setScrolled] = useState(false);
  const progressRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setScrolled(window.scrollY > 12);
      const distance = document.documentElement.scrollHeight - window.innerHeight;
      const progress = distance > 0 ? Math.min(window.scrollY / distance, 1) : 0;
      if (progressRef.current) {
        progressRef.current.style.transform = `scaleX(${progress})`;
      }
    };
    const scheduleUpdate = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const links: MobileNavLink[] = [
    ...MARKETING.nav.links.map((link) => ({
      href: link.href,
      label: marketingText(lang, link.label),
    })),
  ];
  const book = MARKETING.nav.book;

  return (
    <header
      className={`twa-navbar${scrolled ? " twa-navbar--scrolled" : ""}`}
    >
      <span className="twa-scroll-progress" aria-hidden>
        <span ref={progressRef} />
      </span>
      <div className="twa-container twa-navbar__inner">
        <Link href="/" className="twa-wordmark" aria-label={MARKETING.brand.name}>
          {MARKETING.brand.name}
        </Link>

        <nav
          className="twa-navbar__links"
          aria-label={marketingText(lang, MARKETING.nav.primaryLabel)}
        >
          {links.map((link) => (
            <Link key={link.href} href={link.href}>
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="twa-navbar__actions">
          <div className="twa-navbar__desktop-controls">
            <LanguageToggle />
            <ThemeToggle />
            <Link href={portalHref} className="twa-navbar__login">
              {portalLabel}
            </Link>
            <Link href={book.href} className="twa-portal-link">
              {marketingText(lang, book.label)}
            </Link>
          </div>
          {/* Phones: the booking stays one tap away next to the menu. */}
          <Link href={book.href} className="twa-portal-link twa-navbar__book-phone">
            {marketingText(lang, book.short)}
          </Link>
          <MobileNav
            homeHref="/"
            links={links}
            cta={{ href: portalHref, label: portalLabel }}
            menuLabel={marketingText(lang, MARKETING.nav.menuLabel)}
            closeMenuLabel={marketingText(lang, MARKETING.nav.closeMenuLabel)}
            brandName={MARKETING.brand.name}
            showDrawerBrand={false}
          />
        </div>
      </div>
    </header>
  );
}
