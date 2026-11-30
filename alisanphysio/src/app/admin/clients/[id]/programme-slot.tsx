import Link from "next/link";
import { formatMonth, t, type Lang } from "@/lib/i18n";
import { countLabel } from "@/lib/program-summary";
import { titleIsMonth } from "@/lib/program-detail";
import type { ShareState } from "@/lib/share-state";
import DayChips from "@/app/dashboard/day-chips";
import ShareButton, { type ShareTarget } from "@/app/admin/share-dialog";
import ProgramExportButton from "@/components/program-export-button";
import { CopyToButton, ProgrammeMenu, type CopyView } from "./programme-actions";
import { primaryButton, secondaryButton, textLink } from "./ui";

/** A slot's programme, labels computed by the page. */
export interface SlotProgramme {
  id: string;
  title: string;
  monthStart: string;
  dayTitles: string[];
  exerciseCount: number;
}

const eyebrowClass = "text-[11px] font-bold uppercase tracking-[0.14em]";

/**
 * This month / Next month, filled: the programme card. Title (the month,
 * usually; another title shows the month under it), day chips, Edit, Share,
 * PDF, View as client, "Copy to <next month>" (not on next month's own card)
 * and ⋯ with "Save to Programmes library".
 */
export function ProgrammeSlotCard({
  lang,
  eyebrow,
  accent,
  programme,
  copy,
  firstName,
  editHref,
  viewHref,
  libraryHref,
  shareTarget,
  shareInitial,
}: {
  lang: Lang;
  eyebrow: string;
  /** This month: the khaki edge. */
  accent: boolean;
  programme: SlotProgramme;
  copy: CopyView | null;
  firstName: string;
  editHref: string;
  viewHref: string;
  libraryHref: string;
  shareTarget: ShareTarget;
  shareInitial: ShareState;
}) {
  const month = formatMonth(programme.monthStart, lang);
  const monthTitle = titleIsMonth(programme.title, programme.monthStart);
  return (
    <article
      className={`flex min-w-0 flex-col gap-4 rounded-2xl border bg-surface p-5 shadow-soft ${
        accent ? "border-brand/60 ring-1 ring-brand/25" : "border-border"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <p className={`${eyebrowClass} ${accent ? "text-brand" : "text-muted-foreground"}`}>{eyebrow}</p>
          <h3 className="mt-1 font-display text-[22px] font-extrabold leading-tight tracking-tight text-foreground [overflow-wrap:anywhere]">
            {programme.title.trim() || month}
          </h3>
          {!monthTitle && programme.title.trim() && <p className="mt-0.5 text-sm text-muted-foreground">{month}</p>}
        </div>
        <div className="flex flex-none items-center gap-1.5">
          {copy && <CopyToButton copy={copy} firstName={firstName} />}
          <ProgrammeMenu monthLabel={month} firstName={firstName} libraryHref={libraryHref} />
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{countLabel(programme.dayTitles, programme.exerciseCount, lang)}</p>
        <DayChips titles={programme.dayTitles} lang={lang} />
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
        <Link href={editHref} className={primaryButton}>
          {t(lang, "common.edit")}
        </Link>
        <ShareButton target={shareTarget} initial={shareInitial} />
        <ProgramExportButton
          mode="program"
          id={programme.id}
          align="left"
          className={`${secondaryButton} px-3.5 font-medium text-muted-foreground hover:text-brand disabled:cursor-not-allowed disabled:opacity-60`}
        />
        <Link href={viewHref} className={`${textLink} ml-auto`}>
          {t(lang, "admin.viewAsUser")} <span aria-hidden>↗</span>
        </Link>
      </div>
    </article>
  );
}

/**
 * This month / Next month, empty: a dashed card with the month, "Nothing
 * planned yet.", "Continue from <month>" (a copy of the latest earlier
 * programme into this month) and "Other ways to start"; with no earlier
 * programme just "New programme".
 */
export function EmptySlot({
  lang,
  eyebrow,
  monthStart,
  continueFrom,
  chooserHref,
}: {
  lang: Lang;
  eyebrow: string;
  monthStart: string;
  /** The latest earlier programme: its month name and the copy link. */
  continueFrom: { monthName: string; href: string } | null;
  /** Today's new-programme page, for this month. */
  chooserHref: string;
}) {
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-2xl border-[1.5px] border-dashed border-border bg-surface/50 p-5">
      <div>
        <p className={`${eyebrowClass} text-muted-foreground`}>{eyebrow}</p>
        <h3 className="mt-1 font-display text-[22px] font-extrabold leading-tight tracking-tight text-muted-foreground">
          {formatMonth(monthStart, lang)}
        </h3>
      </div>
      <p className="text-sm text-muted-foreground">{t(lang, "acp.nothingPlanned")}</p>
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
        {continueFrom ? (
          <>
            <Link href={continueFrom.href} className={`${primaryButton} min-h-12 px-5 text-[15px]`}>
              {t(lang, "np.continueFrom", { month: continueFrom.monthName })}
            </Link>
            <Link href={chooserHref} className={textLink}>
              {t(lang, "acp.otherWays")}
            </Link>
          </>
        ) : (
          <Link href={chooserHref} className={`${primaryButton} min-h-12 px-5 text-[15px]`}>
            <span aria-hidden className="text-base leading-none">
              +
            </span>
            {t(lang, "np.title")}
          </Link>
        )}
      </div>
    </article>
  );
}
