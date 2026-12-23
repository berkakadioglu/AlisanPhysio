"use client";

import { useId } from "react";
import { CalendarDays } from "lucide-react";
import { useI18n } from "@/app/i18n-provider";
import { thisMonthISO } from "@/lib/month";
import type { TakenMonth } from "@/lib/month-programs";
import { dayAndMonth, monthName } from "@/lib/week";
import { SavedDayModal, SavedDayModalHeader } from "./save-day-dialog";

const CHOICE =
  "block w-full rounded-xl px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2 focus-visible:ring-offset-surface";
const QUIET =
  "min-h-11 rounded-xl px-4 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-pill hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";

/**
 * Save was pressed for a month that has a programme already. Nothing is
 * written before one of the answers: beside it (the client trains with the new
 * one), over it (with Undo), or not at all. The unsaved edits stay either way.
 */
export default function MonthTakenDialog({
  taken,
  clientName,
  timeZone,
  from,
  onAdd,
  onReplace,
  onOpen,
  onClose,
}: {
  taken: TakenMonth;
  clientName: string | null;
  /** The client's: "today" and "from 1 January" are theirs. */
  timeZone?: string | null;
  /** The month of the saved programme that is open in the editor; it is not touched. */
  from: string | null;
  onAdd: () => void;
  onReplace: () => void;
  onOpen: () => void;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const titleId = useId();
  const subtitleId = useId();
  const month = monthName(lang, taken.month);
  const name = clientName?.trim().split(/\s+/)[0] || t("catalog.unnamedClient");
  const now = thisMonthISO(new Date(), timeZone);
  const begins =
    taken.month === now
      ? t("ed.over.addToday", { name })
      : taken.month > now
        ? t("ed.over.addFrom", { name, day: dayAndMonth(lang, taken.month) })
        : t("ed.over.addPast", { month });

  return (
    <SavedDayModal labelledBy={titleId} describedBy={from ? subtitleId : undefined} onClose={onClose}>
      <div className="p-5 sm:p-7" data-twa-month-taken={taken.month}>
        <SavedDayModalHeader
          titleId={titleId}
          subtitleId={subtitleId}
          title={t("ed.over.taken", { month })}
          subtitle={from ? t("ed.over.stays", { month, from: monthName(lang, from) }) : undefined}
          icon={<CalendarDays className="h-5 w-5" />}
          onClose={onClose}
        />
        <div className="mt-6 space-y-2.5">
          <button type="button" onClick={onAdd} className={`${CHOICE} bg-brand-solid text-brand-solid-fg shadow-soft hover:bg-brand-solid-hover`} data-twa-add>
            <span className="block text-[15px] font-semibold">{t("ed.over.add")}</span>
            <span className="mt-0.5 block text-sm leading-snug opacity-85">
              {begins}
              {taken.shared && ` ${t("ed.over.addLink")}`}
            </span>
          </button>
          <button type="button" onClick={onReplace} className={`${CHOICE} border border-border bg-surface text-foreground hover:border-brand/40`} data-twa-replace>
            <span className="block text-[15px] font-semibold">{t("ed.over.replace")}</span>
            <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{t("ed.over.replaceBody")}</span>
          </button>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={onOpen} className={`${QUIET} -ml-4`} data-twa-open>
            {t("ed.over.open", { month })}
          </button>
          <button type="button" onClick={onClose} className={`${QUIET} -mr-4`}>
            {t("common.cancel")}
          </button>
        </div>
      </div>
    </SavedDayModal>
  );
}
