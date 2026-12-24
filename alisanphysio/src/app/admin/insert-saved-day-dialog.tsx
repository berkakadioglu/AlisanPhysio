"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarPlus, ExternalLink, RotateCw } from "lucide-react";
import { useI18n } from "@/app/i18n-provider";
import { daysCount } from "@/lib/i18n";
import type { EditorDay } from "@/lib/program-editor-model";
import { daysFromPicks, type DayPick } from "@/lib/saved-day-picks";
import type { TemplateWithExercises } from "@/lib/types";
import { SavedDayModal, SavedDayModalHeader } from "./save-day-dialog";
import SavedDayPicker from "./editor/saved-day-picker";

/**
 * "Insert saved days…": the same multi-select as the new-programme page.
 * Days are picked in order; "Add N days" hands the editor deep COPIES
 * (`savedDayToEditorDay`), appended after the existing days in pick order.
 * Existing days are never touched. `loadFailed` (from loadSavedDaysForEditor's
 * `savedDaysFailed`): the saved days could not be loaded, so an empty list
 * says so and offers a retry instead of claiming there are no saved days yet.
 */
export default function InsertSavedDayDialog(props: {
  open: boolean;
  onClose: () => void;
  savedDays: TemplateWithExercises[];
  nextDayNumber: number;
  /** The programme has a daily routine: another one comes in as an ordinary day. */
  hasDaily?: boolean;
  /** "Use a saved routine": one day, whose exercises take the place of a text. The daily ones stand first. */
  routine?: boolean;
  onInsert: (days: { day: EditorDay; savedDay: TemplateWithExercises }[]) => void;
  loadFailed?: boolean;
}) {
  if (!props.open) return null;
  // Mounted per opening: search and selection start fresh every time.
  return <InsertPanel {...props} />;
}

function InsertPanel({
  onClose,
  savedDays,
  nextDayNumber,
  hasDaily = false,
  routine = false,
  onInsert,
  loadFailed = false,
}: {
  onClose: () => void;
  savedDays: TemplateWithExercises[];
  nextDayNumber: number;
  /** The programme has a daily routine: another one comes in as an ordinary day. */
  hasDaily?: boolean;
  /** "Use a saved routine": one day, whose exercises take the place of a text. The daily ones stand first. */
  routine?: boolean;
  onInsert: (days: { day: EditorDay; savedDay: TemplateWithExercises }[]) => void;
  loadFailed?: boolean;
}) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const titleId = useId();
  const subtitleId = useId();
  const [picks, setPicks] = useState<DayPick[]>([]);

  const live = savedDays
    .filter((d) => !d.deleted_at)
    .sort((a, b) => (routine ? Number(Boolean(b.is_daily)) - Number(Boolean(a.is_daily)) : 0));
  const byId = new Map(live.map((d) => [d.id, d]));

  function insert() {
    const ids = picks.flatMap((p) => (p.id ? [p.id] : []));
    if (ids.length === 0) return;
    const { days } = daysFromPicks(ids, live);
    onInsert(
      days.flatMap((day) => {
        const savedDay = byId.get(day.sourceTemplateId ?? "");
        return savedDay ? [{ day, savedDay }] : [];
      }),
    );
    onClose();
  }

  const count = picks.length;
  const addLabel = routine
    ? t("ed.daily.useThis")
    : count === 0 ? t("sd.insertTitle") : count === 1 ? (!hasDaily && byId.get(picks[0].id ?? "")?.is_daily ? t("ed.daily.add") : t("sd.addAsDay", { n: nextDayNumber })) : t("sd.addDays", { days: daysCount(lang, count) });

  return (
    <SavedDayModal
      labelledBy={titleId}
      describedBy={subtitleId}
      onClose={onClose}
      className="flex max-w-5xl flex-col md:overflow-hidden"
    >
      <div className="flex-none p-5 pb-0 sm:p-7 sm:pb-0">
        <SavedDayModalHeader
          titleId={titleId}
          subtitleId={subtitleId}
          title={t(routine ? "ed.daily.useSaved" : "sd.insertTitle")}
          subtitle={t(routine ? "ed.daily.useSubtitle" : "sd.insertSubtitle")}
          icon={<CalendarPlus className="h-5 w-5" />}
          onClose={onClose}
        />
      </div>

      {live.length === 0 && loadFailed ? (
        <div role="alert" className="m-5 rounded-2xl bg-danger-tint px-5 py-8 text-center sm:m-7">
          <p className="mx-auto flex max-w-md items-start justify-center gap-2.5 text-sm leading-relaxed text-danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
            <span>{t("sd.loadFailed")}</span>
          </p>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <RotateCw className="h-4 w-4" aria-hidden />
            {t("sd.tryAgain")}
          </button>
        </div>
      ) : live.length === 0 ? (
        <div className="m-5 rounded-2xl border border-dashed border-border px-5 py-10 text-center sm:m-7">
          <p className="mx-auto max-w-md text-sm leading-relaxed text-muted-foreground">{t("sd.insertEmpty")}</p>
          <Link
            href="/admin/programs?tab=saved-days"
            target="_blank"
            rel="noopener"
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            {t("sd.goToSavedDays")}
            <ExternalLink className="h-4 w-4" aria-hidden />
            <span className="sr-only">{t("sd.newTab")}</span>
          </Link>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-7">
          <SavedDayPicker
            savedDays={live}
            picks={picks}
            onChange={(next) => setPicks(routine ? next.slice(-1) : next)}
            firstDayNumber={nextDayNumber}
            hasDaily={hasDaily}
            single={routine}
            onSubmit={insert}
            action={
              <button
                type="button"
                onClick={insert}
                disabled={count === 0}
                className="min-h-12 w-full rounded-xl bg-brand-solid px-5 text-sm font-semibold text-brand-solid-fg shadow-soft transition hover:bg-brand-solid-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {addLabel}
              </button>
            }
          />
        </div>
      )}

      <div className="flex flex-none justify-end border-t border-border px-5 py-3 sm:px-7">
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-xl px-4 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-pill hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          {t("common.cancel")}
        </button>
      </div>
    </SavedDayModal>
  );
}
