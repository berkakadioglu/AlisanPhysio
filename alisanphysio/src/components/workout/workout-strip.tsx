"use client";

/**
 * Workout mode's ONE sticky strip (it takes the day bar's place meanwhile):
 * on a program with 2+ days a "‹" at its left (All days, back to the day
 * list), "<Day> · N min" with a small accent dot (goes to the current
 * exercise), an outline Finish, and a 3 px progress line (no numbers) as its
 * bottom edge. Finish with something required left opens an inline panel
 * under the strip, inside the sticky container (not a dialog): "Finish
 * here?", an unchecked "Also mark the other N as done" (N = the required
 * exercises not fully ticked; skipped and declined optional ones do not
 * count), Keep going / Finish and save, and a "Discard instead" link to
 * "Discard this workout?". No Cancel in the strip.
 */
import { forwardRef, useEffect, useId, useRef, useState } from "react";
import { t, type Lang } from "@/lib/i18n";
import type { WorkoutPanel } from "./use-programme-workout";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const OUTLINE = `min-h-12 flex-1 rounded-xl border border-border px-3 text-[15px] font-semibold text-foreground ${FOCUS}`;
const SOLID = `min-h-12 flex-1 rounded-xl bg-brand-solid px-3 text-[15px] font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover ${FOCUS}`;
const LINK = `inline-flex min-h-11 items-center self-center px-1.5 text-[13px] font-semibold text-muted-foreground underline underline-offset-[3px] ${FOCUS}`;

/** "Also mark the other one as done" / "Also mark the other 3 as done". */
export const markRestLabel = (lang: Lang, n: number): string =>
  n === 1 ? t(lang, "wo.finishAsk.markOne") : t(lang, "wo.finishAsk.markMany", { n });

/**
 * The Finish panel's checkbox and buttons. Mounted each time the panel opens
 * (switching to Discard and back too), so the checkbox always starts unchecked.
 */
function FinishActions({
  lang,
  markCount,
  onPanel,
  onFinishSave,
}: {
  lang: Lang;
  markCount: number;
  onPanel: (panel: WorkoutPanel) => void;
  onFinishSave: (markRest: boolean) => void;
}) {
  const [markRest, setMarkRest] = useState(false);
  const id = useId();
  return (
    <>
      {markCount > 0 && (
        <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 py-1 text-[15px] font-semibold text-foreground">
          <input
            id={id}
            type="checkbox"
            checked={markRest}
            onChange={(event) => setMarkRest(event.target.checked)}
            className={`h-5 w-5 flex-none cursor-pointer accent-[var(--brand)] ${FOCUS}`}
            data-twa-mark-rest
          />
          <span className="min-w-0 break-words [overflow-wrap:anywhere]">{markRestLabel(lang, markCount)}</span>
        </label>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => onPanel(null)} className={OUTLINE}>
          {t(lang, "wo.keepGoing")}
        </button>
        <button type="button" onClick={() => onFinishSave(markCount > 0 && markRest)} className={SOLID}>
          {t(lang, "wo.finishSave")}
        </button>
      </div>
      <button type="button" onClick={() => onPanel("discard")} className={LINK}>
        {t(lang, "wo.discardInstead")}
      </button>
    </>
  );
}

const WorkoutStrip = forwardRef<
  HTMLDivElement,
  {
    lang: Lang;
    dayTitle: string;
    minutes: number;
    /** Ticked units of the required rows, 0..1. */
    progress: number;
    panel: WorkoutPanel;
    /** Required rows not fully ticked (the Finish panel's "Also mark the other N as done"). */
    markCount: number;
    onJump: () => void;
    onFinish: () => void;
    onPanel: (panel: WorkoutPanel) => void;
    /** The panel's Finish and save; `markRest` = its checkbox. */
    onFinishSave: (markRest: boolean) => void;
    onDiscard: () => void;
    /** A programme with 2+ days: the "‹" at the left goes back to the day list. */
    onAllDays?: () => void;
    /** Its outer margins: the top gap, and the bleed through the page padding. */
    edgeClassName: string;
    /** The inner gutter that lines the content up with the rows. */
    padClassName: string;
  }
>(function WorkoutStrip(
  { lang, dayTitle, minutes, progress, panel, markCount, onJump, onFinish, onPanel, onFinishSave, onDiscard, onAllDays, edgeClassName, padClassName },
  ref,
) {
  const finishRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const previous = useRef<WorkoutPanel>(panel);

  // Focus follows the panel: into it when it opens or switches, back to Finish when it closes.
  useEffect(() => {
    const before = previous.current;
    previous.current = panel;
    if (before === panel) return;
    if (panel) panelRef.current?.focus();
    else if (before) finishRef.current?.focus();
  }, [panel]);

  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);

  return (
    <div ref={ref} className={`sticky top-0 z-20 border-b border-border bg-background ${edgeClassName}`} data-twa-strip>
      <div className={`flex min-h-[52px] items-center gap-2 ${padClassName}`}>
        {onAllDays && (
          <button
            type="button"
            onClick={onAllDays}
            aria-label={t(lang, "view.allDays")}
            className={`-ml-2.5 -mr-1 flex h-11 w-11 flex-none items-center justify-center rounded-lg text-[28px] leading-none text-foreground ${FOCUS}`}
            data-twa-all-days
          >
            <span aria-hidden className="-mt-1">
              ‹
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onJump}
          aria-label={t(lang, "wo.strip.jump")}
          className={`${onAllDays ? "" : "-ml-2"} flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 text-left text-foreground ${FOCUS}`}
        >
          <span aria-hidden className="h-2 w-2 flex-none rounded-full bg-brand" />
          <span className="min-w-0 truncate text-[15px] font-bold tabular-nums">
            {t(lang, "wo.strip.text", { day: dayTitle, n: minutes })}
          </span>
        </button>
        <button
          ref={finishRef}
          type="button"
          onClick={onFinish}
          aria-expanded={panel !== null}
          className={`min-h-11 flex-none rounded-full border border-border px-4 text-sm font-bold text-foreground ${FOCUS}`}
        >
          {t(lang, "wo.finish")}
        </button>
      </div>
      <div
        role="progressbar"
        aria-label={t(lang, "wo.progress")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-[3px] overflow-hidden bg-border"
      >
        <span
          className="block h-full bg-brand motion-safe:transition-[width] motion-safe:duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>

      {panel && (
        <div className={padClassName}>
          <div
            ref={panelRef}
            tabIndex={-1}
            role="group"
            aria-labelledby={`twa-wo-panel-${panel}`}
            className="my-3 flex flex-col gap-2.5 rounded-[14px] border border-border bg-surface p-3.5 focus:outline-none"
          >
            <p id={`twa-wo-panel-${panel}`} className="text-[15px] font-bold text-foreground">
              {t(lang, panel === "finish" ? "wo.finishAsk.title" : "wo.discard.title")}
            </p>
            <p className="text-sm leading-[1.45] text-muted-foreground">
              {t(lang, panel === "finish" ? "wo.finishAsk.body" : "wo.discard.body")}
            </p>
            {panel === "finish" ? (
              <FinishActions lang={lang} markCount={markCount} onPanel={onPanel} onFinishSave={onFinishSave} />
            ) : (
              <div className="flex gap-2">
                <button type="button" onClick={() => onPanel(null)} className={SOLID}>
                  {t(lang, "wo.keepGoing")}
                </button>
                <button type="button" onClick={onDiscard} className={OUTLINE}>
                  {t(lang, "wo.discard.go")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

export default WorkoutStrip;
