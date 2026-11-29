"use client";

/**
 * The Up next card, inside the row that was just finished (under its ticks).
 * - next: the target's thumbnail, "Up next", its name and dose; Not yet +
 *   Next exercise, which fills left to right over 5 s and then moves on.
 * - optional-next: "Up next · optional", Skip today / Do it, no fill.
 * - last-done: "Last one done. Nice work." Not yet + Finish and save (fills).
 * - leftover: "That was the last one in the list.", "Go back to <name>" and
 *   Finish and save (no fill).
 * Any pointerdown outside the card, a wheel, a touchmove or a scroll key holds
 * it: the countdown stops for good, Not yet goes, the main button stays
 * unfilled. Never a 'scroll' listener (our own scrollIntoView fires those).
 * With reduced motion nothing fills and nothing moves by itself. The fill is
 * a layer under the label: the label reads even if the animation fails.
 */
import { useEffect, useRef } from "react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewExercise } from "@/lib/programme-view";
import type { UpNextKind } from "@/lib/workout";
import ExerciseThumb from "./thumb";
import { doseLine } from "./workout-text";

const SCROLL_KEYS = new Set([" ", "Spacebar", "PageUp", "PageDown", "ArrowUp", "ArrowDown", "Home", "End"]);

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const OUTLINE_BUTTON = `min-h-[54px] rounded-[14px] border border-border px-4 text-[15px] font-semibold text-foreground ${FOCUS}`;
const SOLID_BUTTON = `relative min-h-[54px] flex-1 overflow-hidden rounded-[14px] bg-brand-solid px-4 text-[17px] font-bold text-brand-solid-fg ${FOCUS}`;
const LINK = `inline-flex min-h-11 items-center self-start text-sm font-semibold text-foreground underline underline-offset-[3px] ${FOCUS}`;

export default function UpNextCard({
  lang,
  kind,
  target,
  leftoverName,
  fraction,
  counting,
  held,
  onHold,
  onNext,
  onFinish,
  onSkipOptional,
  onDoIt,
  onGoBack,
}: {
  lang: Lang;
  kind: UpNextKind;
  /** The row below (next / optional-next). */
  target: ViewExercise | null;
  /** The row above to go back to (leftover). */
  leftoverName: string | null;
  /** How far the main button is filled, 0..1. */
  fraction: number;
  /** The countdown runs (not held, a counting kind, no reduced motion): listen for interactions. */
  counting: boolean;
  held: boolean;
  onHold: (kind: "pointer" | "other") => void;
  onNext: () => void;
  onFinish: () => void;
  onSkipOptional: () => void;
  onDoIt: () => void;
  onGoBack: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!counting) return;
    const onPointer = (event: PointerEvent) => {
      const card = ref.current;
      if (card && event.target instanceof Node && card.contains(event.target)) return;
      onHold("pointer");
    };
    const onMove = () => onHold("other");
    const onKey = (event: KeyboardEvent) => {
      if (SCROLL_KEYS.has(event.key)) onHold("other");
    };
    const passive: AddEventListenerOptions = { capture: true, passive: true };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("wheel", onMove, passive);
    document.addEventListener("touchmove", onMove, passive);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("wheel", onMove, passive);
      document.removeEventListener("touchmove", onMove, passive);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [counting, onHold]);

  const showTarget = (kind === "next" || kind === "optional-next") && target;
  // Not yet: only while a counting card still counts.
  const canHold = (kind === "next" || kind === "last-done") && !held && counting;
  const fills = kind === "next" || kind === "last-done";

  return (
    <div
      ref={ref}
      className="flex scroll-mb-4 scroll-mt-[calc(var(--twa-sticky-h,0px)+8px)] flex-col gap-3 rounded-[14px] border border-border bg-background p-3"
      data-twa-upnext={kind}
    >
      {showTarget && (
        <div className="flex min-w-0 items-center gap-3">
          <ExerciseThumb videoId={target.videoId} size="card" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">
              {t(lang, kind === "optional-next" ? "wo.up.nextOptional" : "wo.up.next")}
            </span>
            <span className="break-words text-[15px] font-bold leading-[1.3] text-foreground [overflow-wrap:anywhere]">
              {target.name}
            </span>
            <span className="text-[13px] text-muted-foreground tabular-nums">{doseLine(lang, target.dose)}</span>
          </span>
        </div>
      )}

      {kind === "optional-next" && (
        <>
          <p className="text-sm leading-[1.45] text-muted-foreground">{t(lang, "wo.up.optionalNote")}</p>
          <div className="flex gap-2">
            <button type="button" onClick={onSkipOptional} className={`${OUTLINE_BUTTON} flex-1 text-base font-bold`}>
              {t(lang, "wo.skipToday")}
            </button>
            <button type="button" onClick={onDoIt} className={`${SOLID_BUTTON} text-base`}>
              {t(lang, "wo.up.doIt")}
            </button>
          </div>
        </>
      )}

      {kind === "last-done" && <p className="text-[15px] font-bold text-foreground">{t(lang, "wo.up.lastDone")}</p>}

      {kind === "leftover" && (
        <div className="flex flex-col gap-0.5">
          <p className="text-[15px] font-bold text-foreground">{t(lang, "wo.up.leftover")}</p>
          {leftoverName && (
            <button type="button" onClick={onGoBack} className={LINK}>
              {t(lang, "wo.up.goBack", { name: leftoverName })}
            </button>
          )}
        </div>
      )}

      {kind !== "optional-next" && (
        <div className="flex gap-2">
          {canHold && (
            <button type="button" onClick={() => onHold("other")} className={`${OUTLINE_BUTTON} flex-none`}>
              {t(lang, "wo.up.notYet")}
            </button>
          )}
          <button type="button" onClick={kind === "next" ? onNext : onFinish} className={SOLID_BUTTON}>
            {fills && (
              <span
                aria-hidden
                className="absolute inset-y-0 left-0 bg-[var(--brand-solid-fill)] motion-safe:transition-[width] motion-safe:duration-[250ms] motion-safe:ease-linear"
                style={{ width: `${Math.round(Math.min(1, Math.max(0, fraction)) * 1000) / 10}%` }}
              />
            )}
            <span className="relative">{t(lang, kind === "next" ? "wo.up.go" : "wo.finishSave")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
