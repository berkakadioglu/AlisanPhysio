"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Copy, Ellipsis } from "lucide-react";
import type { ShareState } from "@/lib/share-state";
import { useI18n } from "@/app/i18n-provider";
import ShareButton, { type ShareTarget } from "@/app/admin/share-dialog";
import ProgramExportButton from "@/components/program-export-button";
import Popover, { PopDivider, popItemClass, usePopover } from "./popover";
import { iconButton, primaryButton, secondaryButton } from "./ui";

/** "Copy to <next month>" for one programme, labels already in the UI language. */
export type CopyView =
  | { kind: "free"; monthName: string; href: string }
  | {
      kind: "taken";
      /** "December": next month, which already has a programme. */
      monthName: string;
      /** "November": the programme being copied. */
      sourceName: string;
      openHref: string;
      /** "January": the first month after next without a programme. */
      freeName: string;
      freeHref: string;
    };

/**
 * The "<Month> already has a programme" panel: one programme a month, so it
 * never overwrites. Open next month's programme, or copy into the next free
 * month (a link to the new-programme editor, nothing saved until Save).
 */
function TakenPanel({ copy, firstName }: { copy: Extract<CopyView, { kind: "taken" }>; firstName: string }) {
  const { t } = useI18n();
  const { close } = usePopover();
  const headingId = useId();
  const ref = useRef<HTMLDivElement>(null);
  // Shown in place of the menu row that opened it: focus moves into it.
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[data-twa-pop-item]")?.focus();
  }, []);
  return (
    <div ref={ref} role="alertdialog" aria-labelledby={headingId} className="flex flex-col gap-2.5 p-2">
      <p id={headingId} className="text-base font-bold text-foreground">
        {t("acp.takenTitle", { month: copy.monthName })}
      </p>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {t("acp.takenBody", { name: firstName, month: copy.monthName, source: copy.sourceName })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Link href={copy.openHref} data-twa-pop-item className={`${primaryButton} flex-1 basis-40`}>
          {t("acp.open", { month: copy.monthName })}
        </Link>
        <Link href={copy.freeHref} data-twa-pop-item className={`${secondaryButton} flex-1 basis-40 shadow-none`}>
          {t("acp.copyTo", { month: copy.freeName })}
        </Link>
      </div>
      <button
        type="button"
        data-twa-pop-item
        onClick={() => close(true)}
        className="min-h-11 self-center px-3 text-sm font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        {t("common.cancel")}
      </button>
    </div>
  );
}

const copyButtonClass = `${secondaryButton} px-3.5`;

/**
 * The visible "Copy to <next month>" on a programme card: a link when next
 * month is free, otherwise a button that opens the taken panel (no navigation).
 */
export function CopyToButton({ copy, firstName }: { copy: CopyView; firstName: string }) {
  const { t } = useI18n();
  const label = (
    <>
      <Copy className="h-4 w-4 flex-none" aria-hidden />
      {t("acp.copyTo", { month: copy.monthName })}
    </>
  );
  if (copy.kind === "free") {
    return (
      <Link href={copy.href} className={copyButtonClass}>
        {label}
      </Link>
    );
  }
  return (
    <Popover trigger={label} triggerClassName={copyButtonClass} width={360} panelLabel={t("acp.takenTitle", { month: copy.monthName })}>
      <TakenPanel copy={copy} firstName={firstName} />
    </Popover>
  );
}

/** The PDF control as a menu row: picking a language starts the download, then the menu closes. */
function PdfItem({ id }: { id: string }) {
  const { close } = usePopover();
  return (
    <div
      data-twa-pop-wrap
      onClick={(e) => {
        if (e.target instanceof Element && e.target.closest('[role="menuitem"]')) close(true);
      }}
    >
      <ProgramExportButton mode="program" id={id} align="left" className={`${popItemClass} disabled:opacity-60`} />
    </div>
  );
}

/**
 * A programme's ⋯ (cards, Past and Later rows): "Copy to <next month>" (rows;
 * a link, or the taken panel in place), "Save to Programmes library", and on
 * rows the card actions a row has no room for: Share, PDF, View as client.
 * Kept mounted while closed so the Share dialog and a PDF download outlive it.
 */
export function ProgrammeMenu({
  monthLabel,
  firstName,
  copy,
  libraryHref,
  share,
  pdfId,
  viewHref,
}: {
  /** "November 2026", for the trigger's accessible name. */
  monthLabel: string;
  firstName: string;
  copy?: CopyView | null;
  libraryHref: string;
  share?: { target: ShareTarget; initial: ShareState } | null;
  pdfId?: string | null;
  viewHref?: string | null;
}) {
  const { t } = useI18n();
  const [view, setView] = useState<"menu" | "taken">("menu");
  const rowActions = Boolean(share || pdfId || viewHref);

  const items = (
    <>
      {copy?.kind === "free" && (
        <Link href={copy.href} data-twa-pop-item className={popItemClass}>
          <Copy className="h-4 w-4 flex-none text-muted-foreground" aria-hidden />
          {t("acp.copyTo", { month: copy.monthName })}
        </Link>
      )}
      {copy?.kind === "taken" && (
        <button type="button" data-twa-pop-item className={popItemClass} onClick={() => setView("taken")}>
          <Copy className="h-4 w-4 flex-none text-muted-foreground" aria-hidden />
          {t("acp.copyTo", { month: copy.monthName })}
        </button>
      )}
      <Link href={libraryHref} data-twa-pop-item className={`${popItemClass} min-h-14 flex-col items-start justify-center gap-0.5`}>
        <span>{t("acp.saveToLibrary")}</span>
        <span className="text-xs font-normal text-muted-foreground">{t("acp.saveToLibraryHint")}</span>
      </Link>
      {rowActions && <PopDivider />}
      {share && (
        // The Share trigger restyled as a menu row; its dialog is portalled.
        <div data-twa-pop-wrap className="[&>button]:w-full [&>button]:justify-start [&>button]:gap-2.5 [&>button]:rounded-lg [&>button]:px-3 [&>button]:text-[15px] [&>button]:text-foreground [&>button:hover]:bg-pill [&>button:hover]:text-foreground">
          <ShareButton compact target={share.target} initial={share.initial} />
        </div>
      )}
      {pdfId && <PdfItem id={pdfId} />}
      {viewHref && (
        <Link href={viewHref} data-twa-pop-item className={popItemClass}>
          {t("admin.viewAsUser")} <span aria-hidden className="text-muted-foreground">↗</span>
        </Link>
      )}
    </>
  );

  return (
    <Popover
      label={t("acp.moreFor", { month: monthLabel })}
      trigger={<Ellipsis className="h-5 w-5" aria-hidden />}
      triggerClassName={iconButton}
      keepMounted={rowActions}
      onOpenChange={(open) => {
        if (!open) setView("menu");
      }}
    >
      {view === "taken" && copy?.kind === "taken" ? <TakenPanel copy={copy} firstName={firstName} /> : items}
    </Popover>
  );
}
