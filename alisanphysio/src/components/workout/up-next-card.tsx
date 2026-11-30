"use client";

/**
 * The Up next card, inside the row that was just finished (under its ticks).
 * - next: the target's thumbnail, "Up next", its name and dose; Not yet +
 *   Next exercise, which fills left to right over 5 s and then moves on.
 * - optional-next: "Up next · optional", Skip today / Do it, no fill.
 * - last-done: "Last one done. Nice work." Not yet + Finish and save (fills).
 * - leftover: "That was the last one in the list.", "Go back to <name>" and
 *   Finish and save (no fill).
 *
 * The countdown runs only while the card is at least half on screen (below
 * the sticky strip) and the page is visible; otherwise it pauses and later
 * resumes where it was (onPause / onResume). Scrolling or touching the page
 * never stops it: no document-wide pointer, wheel, touch or key listeners.
 * It stops for good on Not yet (and How to do it, the Finish panel, another
 * row, an untick: the hook's business). With reduced motion nothing fills and
 * nothing moves by itself.
 *
 * The fill: a layer over the whole button with its own copy of the label,
 * clipped to the filled width (clip-path), so the label reads in the button's
 * text colour over the unfilled part and in the fill's text colour over the
 * filled part (tests/workout-contrast.test.cjs checks FILL against the
 * tokens: >= 3:1 against the button, >= 4.5:1 for both labels, light and
 * dark). The first label is the real one; the copy is aria-hidden. Without
 * clip-path the layer covers the whole button and its label still reads.
 */
import { useEffect, useRef } from "react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewExercise } from "@/lib/programme-view";
import type { UpNextKind } from "@/lib/workout";
import ExerciseThumb from "./thumb";
import { doseLine } from "./workout-text";

/** "At least half on screen". */
const HALF = 0.5;

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const OUTLINE_BUTTON = `min-h-[54px] rounded-[14px] border border-border px-4 text-[15px] font-semibold text-foreground ${FOCUS}`;
const SOLID_BUTTON = `relative min-h-[54px] flex-1 overflow-hidden rounded-[14px] bg-brand-solid px-4 text-[17px] font-bold text-brand-solid-fg ${FOCUS}`;
/** Not yet: tinted, clearly not the main button. */
const NOT_YET_BUTTON = `min-h-[54px] flex-none rounded-[14px] bg-brand-tint px-4 text-[15px] font-semibold text-brand ${FOCUS}`;
/** The filled part of the main button and its label (tokens only; the contrast test reads them from this line). */
const FILL = "bg-[var(--brand-solid-fill)] text-[var(--brand-solid-fill-fg)]";
const LINK = `inline-flex min-h-11 items-center self-start text-sm font-semibold text-foreground underline underline-offset-[3px] ${FOCUS}`;

/** `clip-path: inset(...)` that keeps the left `fraction` (0..1) of the layer. */
function fillClip(fraction: number): string {
  const rest = Math.round((1 - Math.min(1, Math.max(0, fraction))) * 1000) / 10;
  return `inset(0 ${rest}% 0 0)`;
}

/** The sticky strip's height on the page (--twa-sticky-h, set by the programme view), in px. */
function stickyHeight(el: Element): number {
  try {
    const value = parseFloat(getComputedStyle(el).getPropertyValue("--twa-sticky-h"));
    return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  } catch {
    return 0;
  }
}

export default function UpNextCard({
  lang,
  kind,
  target,
  leftoverName,
  fraction,
  counting,
  onNotYet,
  onPause,
  onResume,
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
  /**
   * The countdown counts (a counting kind, not held, no reduced motion), running
   * or paused: Not yet shows, and the card watches whether it is on screen.
   */
  counting: boolean;
  onNotYet: () => void;
  onPause: () => void;
  onResume: () => void;
  onNext: () => void;
  onFinish: () => void;
  onSkipOptional: () => void;
  onDoIt: () => void;
  onGoBack: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Pause while less than half on screen or the page is hidden; resume when both are back.
  useEffect(() => {
    const card = ref.current;
    if (!counting || !card) return;
    let onScreen = true;
    const sync = () => {
      if (onScreen && document.visibilityState !== "hidden") onResume();
      else onPause();
    };
    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          // A hair of tolerance: the ratio reported at the crossing can round just below it.
          onScreen = entry.isIntersecting && entry.intersectionRatio >= HALF - 0.001;
          sync();
        },
        // The sticky strip covers the top of the screen.
        { threshold: HALF, rootMargin: `-${stickyHeight(card)}px 0px 0px 0px` },
      );
      observer.observe(card);
    } else {
      sync();
    }
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      // The card goes (another day's tab, say) while it still counts: keep its time.
      onPause();
    };
  }, [counting, onPause, onResume]);

  const showTarget = (kind === "next" || kind === "optional-next") && target;
  const fills = kind === "next" || kind === "last-done";
  const mainLabel = t(lang, kind === "next" ? "wo.up.go" : "wo.finishSave");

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
          {fills && counting && (
            <button type="button" onClick={onNotYet} className={NOT_YET_BUTTON} data-twa-notyet>
              {t(lang, "wo.up.notYet")}
            </button>
          )}
          <button type="button" onClick={kind === "next" ? onNext : onFinish} className={SOLID_BUTTON}>
            <span>{mainLabel}</span>
            {fills && (
              <span
                aria-hidden
                className={`absolute inset-0 flex select-none items-center justify-center px-4 text-center ${FILL} motion-safe:transition-[clip-path] motion-safe:duration-[250ms] motion-safe:ease-linear`}
                style={{ clipPath: fillClip(fraction), WebkitClipPath: fillClip(fraction) }}
                data-twa-fill
              >
                {mainLabel}
              </span>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
