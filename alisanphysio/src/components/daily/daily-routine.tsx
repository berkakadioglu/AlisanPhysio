"use client";

/**
 * The daily routine on a page: a strip of its own with one circle for all of
 * it, and the sheet behind the rest of the strip. Done every day, next to the
 * workouts, and never one of them. No reminder, no streak.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import Still from "@/components/deck/still";
import type { PainDesk } from "@/components/pain/use-pain";
import { isWritten, routineLine, routineMinutes } from "@/lib/daily";
import { t, type Lang } from "@/lib/i18n";
import { dayPicture, type ViewDay } from "@/lib/programme-view";
import DailySheet from "./daily-sheet";
import type { DailyDesk } from "./use-daily";
import styles from "./daily.module.css";

const TOAST_MS = 5000;

/** What the strip and the sheet both need to know of the routine itself. */
export const routineOf = (day: ViewDay) => ({
  written: isWritten(day.exercises.map((e) => ({ ...e, video: Boolean(e.videoId || e.externalUrl) }))),
  minutes: routineMinutes(day.exercises),
});

export default function DailyRoutine({
  lang,
  day,
  dayNumber,
  desk,
  pain = null,
  className = "",
  onSheet,
}: {
  lang: Lang;
  day: ViewDay;
  /** Its place in the program, for a pain report. */
  dayNumber: number;
  /** The ticks; null on an older month: there it is only looked at. */
  desk: DailyDesk | null;
  pain?: PainDesk | null;
  className?: string;
  /** The sheet has a video player of its own: the page's other one makes room. */
  onSheet?: (open: boolean) => void;
}) {
  const { written, minutes } = useMemo(() => routineOf(day), [day]);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(0);

  const show = useCallback(
    (next: boolean) => {
      setOpen(next);
      onSheet?.(next);
    },
    [onSheet],
  );
  /** All of it is done now: said once, for a moment, with the way back. */
  const said = useCallback((all: boolean) => setToast((n) => (all ? n + 1 : 0)), []);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(0), TOAST_MS);
    return () => window.clearTimeout(id);
  }, [toast]);

  const asked = day.exercises.filter((e) => !e.off).length;
  const state = desk?.state ?? { ticked: [], done: 0, total: asked, all: false };
  const { all } = state;
  return (
    <section aria-label={t(lang, "daily.title")} className={className} data-twa-daily={all ? "done" : "open"}>
      <div className={styles.strip} data-twa-done={all || undefined}>
        <button type="button" aria-haspopup="dialog" onClick={() => show(true)} className={styles.open} data-twa-daily-open>
          <span aria-hidden className={styles.thumb}>
            <Still videoId={dayPicture(day)} />
          </span>
          <span className={styles.words}>
            <b>{t(lang, "daily.title")}</b>
            <span data-twa-daily-line>{routineLine(lang, state, { written, minutes, week: desk?.week ?? 0 })}</span>
          </span>
        </button>
        {desk && (
          <button
            type="button"
            aria-pressed={all}
            aria-label={t(lang, "daily.allAria")}
            onClick={() => said(desk.toggleAll())}
            className={styles.mark}
            data-twa-daily-all
          >
            {t(lang, all ? "daily.done" : "daily.ask")}
            <span className={styles.ring}>
              <Check aria-hidden strokeWidth={3.2} />
            </span>
          </button>
        )}
      </div>
      <div role="status" className={styles.toast}>
        {toast > 0 && desk && (
          <p key={toast} data-twa-daily-toast>
            {t(lang, "daily.toast")}
            <button
              type="button"
              onClick={() => {
                desk.undo();
                setToast(0);
              }}
            >
              {t(lang, "deck.undo")}
            </button>
          </p>
        )}
      </div>
      {open && (
        <DailySheet
          lang={lang}
          day={day}
          dayNumber={dayNumber}
          desk={desk}
          pain={pain}
          written={written}
          onDone={() => said(true)}
          onClose={() => show(false)}
        />
      )}
    </section>
  );
}
