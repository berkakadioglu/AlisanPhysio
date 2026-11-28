"use client";

/**
 * The exercise screen's dock (bottom of the column): what comes next with
 * Later / Skip, then Back and the big primary; while an optional exercise asks
 * first, "Skip it" / "Do it" instead. Under it the one thin progress bar.
 */
import { ChevronLeft } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay } from "@/lib/programme-view";
import { canBack, canLater, canSkip, progressFraction, upNext, type WorkoutSession } from "@/lib/workout";
import type { StepInput } from "./use-workout-session";
import { ProgressBar } from "./workout-parts";

const PILL =
  "min-h-11 flex-none rounded-full border border-border px-3.5 text-sm font-semibold text-foreground transition hover:border-foreground/40 disabled:opacity-40 disabled:hover:border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const SOLID =
  "h-[58px] min-w-0 flex-1 rounded-2xl bg-brand-solid px-4 text-[17px] font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

export default function WorkoutDock({
  lang,
  day,
  session,
  optional,
  primaryLabel,
  onPrimary,
  onStep,
}: {
  lang: Lang;
  day: ViewDay;
  session: WorkoutSession;
  /** The optional question is open (Skip it / Do it instead of the two rows). */
  optional: boolean;
  primaryLabel: string;
  onPrimary: () => void;
  onStep: (input: StepInput) => void;
}) {
  const next = upNext(session);

  return (
    <div className="flex flex-none flex-col gap-2.5 border-t border-border bg-background px-5 pt-2 pb-[max(14px,env(safe-area-inset-bottom))]">
      {optional ? (
        <div className="flex gap-2.5 pt-1.5">
          <button
            type="button"
            onClick={() => onStep({ type: "skip" })}
            className="h-[58px] min-w-0 flex-1 rounded-2xl border border-border bg-surface px-4 text-[17px] font-bold text-foreground transition hover:border-foreground/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            {t(lang, "wo.opt.skip")}
          </button>
          <button type="button" onClick={() => onStep({ type: "acceptOptional" })} className={SOLID}>
            {t(lang, "wo.opt.do")}
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">
              {next === null ? (
                <>
                  <span className="font-bold text-foreground">{t(lang, "wo.lastOne")}</span> {t(lang, "wo.almostThere")}
                </>
              ) : (
                <>
                  <span className="font-bold text-foreground">{t(lang, "wo.next")}</span> {day.exercises[next]?.name}
                </>
              )}
            </p>
            <button type="button" onClick={() => onStep({ type: "later" })} disabled={!canLater(session)} className={PILL}>
              {t(lang, "wo.later")}
            </button>
            <button type="button" onClick={() => onStep({ type: "skip" })} disabled={!canSkip(session)} className={PILL}>
              {t(lang, "wo.skip")}
            </button>
          </div>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => onStep({ type: "back" })}
              disabled={!canBack(session)}
              aria-label={t(lang, "wo.back")}
              className="flex size-[58px] flex-none items-center justify-center rounded-2xl border border-border bg-surface text-foreground transition hover:border-foreground/40 disabled:opacity-40 disabled:hover:border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              <ChevronLeft aria-hidden className="size-[22px]" />
            </button>
            <button type="button" onClick={onPrimary} className={SOLID}>
              {primaryLabel}
            </button>
          </div>
        </>
      )}
      <ProgressBar fraction={progressFraction(session)} label={t(lang, "wo.progress")} />
    </div>
  );
}
