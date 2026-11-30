"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import Link from "next/link";
import { useI18n } from "@/app/i18n-provider";
import { ProgrammeMenu } from "./programme-actions";
import { textLink } from "./ui";

/** One compact Past / Later row, every label already in the UI language. */
export interface ProgrammeRowData {
  id: string;
  /** "October 2026" */
  month: string;
  /** "3 days" */
  days: string;
  /** "Upper body · Lower body · Daily Physiotherapy Routine" */
  titles: string;
  /** Past rows: "Review sent Oct 31, 2026" or "No review". */
  review?: { label: string; sent: boolean } | null;
  /** The row opens the editor. */
  editHref: string;
  menu: ComponentProps<typeof ProgrammeMenu>;
}

/**
 * Past (newest first) and Later (soonest first) as one-line rows: month,
 * "N days", the day titles (ellipsis), the review state on Past, and ⋯. With
 * `limit`, that many rows and then "Show all (N)".
 */
export default function ProgrammeRows({
  rows,
  limit,
  showReview = false,
}: {
  rows: ProgrammeRowData[];
  limit?: number;
  showReview?: boolean;
}) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  const firstMore = useRef<HTMLAnchorElement>(null);
  const revealed = useRef(false);
  const cut = limit && !all && rows.length > limit ? limit : rows.length;

  // "Show all" disappears when pressed: focus moves to the first row it revealed.
  useEffect(() => {
    if (all && !revealed.current) {
      revealed.current = true;
      firstMore.current?.focus();
    }
  }, [all]);

  const columns = showReview
    ? "sm:grid-cols-[9.5rem_4.5rem_minmax(0,1fr)_11rem]"
    : "sm:grid-cols-[9.5rem_4.5rem_minmax(0,1fr)]";

  return (
    <div className="space-y-2">
      <ul className="rounded-2xl border border-border bg-surface shadow-soft">
        {rows.slice(0, cut).map((row, i) => (
          <li
            key={row.id}
            className={`flex items-center gap-2 py-1 pl-2 pr-2 sm:pl-3 ${i > 0 ? "border-t border-border" : ""}`}
          >
            <Link
              ref={limit && i === limit ? firstMore : undefined}
              href={row.editHref}
              className={`grid min-h-[52px] min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 rounded-xl px-2 py-2 transition hover:bg-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 sm:gap-x-4 ${columns}`}
            >
              <span className="text-sm font-bold text-foreground">{row.month}</span>
              <span className="text-[13px] text-muted-foreground">{row.days}</span>
              <span className="col-span-2 truncate text-sm text-muted-foreground sm:col-span-1">
                {row.titles}
              </span>
              {showReview && row.review && (
                <span
                  className={`col-span-2 text-[13px] sm:col-span-1 ${
                    row.review.sent ? "font-semibold text-brand" : "text-muted-foreground"
                  }`}
                >
                  {row.review.label}
                </span>
              )}
            </Link>
            <ProgrammeMenu {...row.menu} />
          </li>
        ))}
      </ul>
      {cut < rows.length && (
        <button type="button" onClick={() => setAll(true)} className={`${textLink} px-2`}>
          {t("acp.showAll", { n: rows.length })}
        </button>
      )}
    </div>
  );
}
