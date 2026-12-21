"use client";

/**
 * The frame around every client page: Program, Progress and, when Alişan
 * switched it on, Nutrition. Used by /dashboard and by the staff preview,
 * which passes its own route root. Signing in and loading stay in the layouts.
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Apple, BarChart2, Dumbbell, type LucideIcon } from "lucide-react";
import { activeTabFor, type ClientTabId } from "@/lib/client-view";
import LinkPulse from "./link-pulse";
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
  footer,
  children,
}: {
  base: string;
  tabs: ClientTab[];
  /** The navigation's name for a screen reader. */
  label: string;
  /** The staff preview: inside a staff page, under its banner. */
  preview?: boolean;
  /** Under every page but the program, which has its own place for it. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const active = activeTabFor(usePathname(), base);
  return (
    <div className={`${styles.app} ${preview ? styles.preview : ""}`}>
      <nav aria-label={label} className={styles.tabs}>
        <div className={styles.tabRow}>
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
    </div>
  );
}
