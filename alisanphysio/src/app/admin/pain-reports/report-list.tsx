"use client";

import Link from "next/link";
import LinkPulse from "@/components/client-home/link-pulse";
import Still from "@/components/deck/still";
import { LevelBars } from "@/components/pain/pain-parts";
import { t, type Lang } from "@/lib/i18n";
import type { PainLevel } from "@/lib/pain";

export interface ReportRow {
  id: string;
  name: string;
  exercise: string;
  picture: string | null;
  level: PainLevel;
  when: string;
  state: string | null;
  unseen: boolean;
}

export default function ReportList({
  lang,
  rows,
  base,
  selected,
  chosen,
}: {
  lang: Lang;
  rows: ReportRow[];
  base: string;
  selected: string | null;
  /** Opened from its address; else the first one only stands beside the list. */
  chosen: boolean;
}) {
  return (
    <ul className="mt-2.5 space-y-0.5" data-twa-reports>
      {rows.map((row) => {
        const on = row.id === selected;
        return (
          <li key={row.id}>
            <Link
              href={`${base}${base.includes("?") ? "&" : "?"}report=${row.id}`}
              scroll={false}
              aria-current={on && chosen ? "true" : undefined}
              data-twa-unseen={row.unseen || undefined}
              className={`block rounded-2xl p-2.5 transition hover:bg-pill focus-visible:outline-2 focus-visible:outline-brand ${on ? "md:bg-pill" : ""}`}
            >
              <LinkPulse className="flex items-center gap-3">
                <span aria-hidden className="size-[60px] flex-none overflow-hidden rounded-[13px]">
                  <Still videoId={row.picture} lazy />
                </span>
                <span className="min-w-0 flex-1 leading-snug">
                  <span className="flex items-center gap-2 font-semibold text-foreground">
                    <span className="truncate">{row.name}</span>
                    {row.unseen && (
                      <span className="flex-none rounded-full bg-play-badge px-2 py-0.5 text-xs font-bold text-play-badge-fg">{t(lang, "reports.new")}</span>
                    )}
                  </span>
                  <span className="block truncate text-foreground">{row.exercise}</span>
                  <span className="block text-sm text-muted-foreground first-letter:uppercase">
                    {row.when}
                    {row.state && `, ${row.state}`}
                  </span>
                </span>
                <LevelBars level={row.level} />
                <span className="sr-only">{t(lang, `pain.${row.level}.low`)}</span>
              </LinkPulse>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
