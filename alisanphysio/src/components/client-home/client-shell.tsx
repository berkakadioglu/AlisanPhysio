"use client";

/**
 * The frame around every client page: Program, Progress, Nutrition when Alişan
 * switched it on, and last the Menu, which is on every page in the same place.
 * Used by /dashboard and by the staff preview, which passes its own route root
 * and has no menu. Signing in and loading stay in the layouts.
 */
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Apple, BarChart2, Dumbbell, type LucideIcon } from "lucide-react";
import { activeTabFor, type ClientTabId } from "@/lib/client-view";
import { t, type Lang } from "@/lib/i18n";
import type { ClientMenu } from "@/lib/program-home-data";
import AccountMenu from "./account-menu";
import LinkPulse from "./link-pulse";
import ProgramsSheet from "./programs-sheet";
import { useFresh } from "./use-fresh";
import styles from "./client-home.module.css";

export interface ClientTab {
  id: ClientTabId;
  href: string;
  label: string;
}

const ICONS: Record<ClientTabId, LucideIcon> = { program: Dumbbell, progress: BarChart2, nutrition: Apple };

export default function ClientShell({
  base,
  tabs,
  label,
  preview = false,
  lang,
  menu = null,
  footer,
  children,
}: {
  base: string;
  tabs: ClientTab[];
  /** The navigation's name for a screen reader. */
  label: string;
  /** The staff preview: inside a staff page, under its banner. */
  preview?: boolean;
  lang: Lang;
  /** What the Menu shows; null = no Menu (the staff preview). */
  menu?: ClientMenu | null;
  /** Under every page but the program, which has its own place for it. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  useFresh(!preview);
  const active = activeTabFor(pathname, base);
  const [sheet, setSheet] = useState<"menu" | "programs" | null>(null);
  // Another page: whatever was open belongs to the one before.
  const [on, setOn] = useState(pathname);
  if (on !== pathname) {
    setOn(pathname);
    setSheet(null);
  }
  const close = () => setSheet(null);
  /** The program on the page: the client's home, or one month's page. */
  const open = active !== "program" ? null : pathname === base ? (menu?.programs.find((p) => p.now)?.id ?? null) : pathname.slice(base.length + 1);
  return (
    <div className={`${styles.app} ${preview ? styles.preview : ""}`}>
      <nav aria-label={label} className={styles.tabs}>
        <div className={styles.tabRow} data-twa-tabs={tabs.length + (menu ? 1 : 0)}>
          {tabs.map(({ id, href, label: text }) => {
            const Icon = ICONS[id];
            return (
              <Link key={id} href={href} aria-current={active === id ? "page" : undefined} className={styles.tab}>
                <LinkPulse>
                  <Icon aria-hidden strokeWidth={2.2} className="size-[22px] flex-none" />
                  <span className="truncate">{text}</span>
                </LinkPulse>
              </Link>
            );
          })}
          {menu && (
            <button type="button" aria-haspopup="dialog" onClick={() => setSheet("menu")} className={styles.tab} data-twa-menu>
              <span>
                <i aria-hidden className={styles.me}>
                  {menu.client.initials}
                </i>
                <span className="truncate">{t(lang, "menu.tab")}</span>
              </span>
            </button>
          )}
        </div>
      </nav>
      {active === "program" ? (
        children
      ) : (
        <div className={styles.page}>
          {children}
          {footer != null && <footer className="mt-10 text-center">{footer}</footer>}
        </div>
      )}
      {menu && sheet === "menu" && (
        <AccountMenu
          lang={lang}
          client={menu.client}
          programs={menu.programs}
          forget={menu.forget}
          credit={footer}
          onPrograms={() => setSheet("programs")}
          onClose={close}
        />
      )}
      {menu && sheet === "programs" && (
        <ProgramsSheet lang={lang} base={base} programs={menu.programs} open={open} client={menu.client.staff ? null : menu.client.id} onClose={close} />
      )}
    </div>
  );
}
