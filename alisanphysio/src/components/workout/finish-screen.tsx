"use client";

/**
 * FINISH screen of workout mode: a check, "<Day> done", the time and the
 * skipped count (optional exercises don't count), and Back to program. The
 * stored session is already gone by now (use-workout-session).
 */
import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { FinishStats } from "@/lib/workout";

export default function FinishScreen({
  lang,
  title,
  stats,
  onClose,
}: {
  lang: Lang;
  title: string;
  stats: FinishStats;
  onClose: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // The primary that got here is gone: start reading at the heading.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1 flex-col items-center gap-3.5 overflow-y-auto overscroll-contain px-6 pt-[clamp(40px,12dvh,96px)] pb-5 text-center">
        <span className="flex size-[92px] flex-none items-center justify-center rounded-full bg-play-badge">
          <Check aria-hidden strokeWidth={2.6} className="size-11 text-play-badge-fg" />
        </span>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="mt-2.5 break-words font-display text-[34px] font-extrabold leading-[1.05] tracking-[-0.02em] text-foreground outline-none [overflow-wrap:anywhere]"
        >
          {t(lang, "wo.finish.title", { day: title })}
        </h1>
        <p className="text-base text-muted-foreground">{t(lang, "wo.finish.body")}</p>
        <dl className="mt-3.5 grid w-full grid-cols-2 gap-2.5 text-left">
          <div className="flex flex-col-reverse rounded-2xl border border-border bg-surface p-4">
            <dt className="mt-1 text-[13px] text-muted-foreground">{t(lang, "wo.finish.time")}</dt>
            <dd className="font-display text-[26px] font-extrabold leading-tight text-foreground">
              {t(lang, "wo.finish.minutes", { n: stats.minutes })}
            </dd>
          </div>
          <div className="flex flex-col-reverse rounded-2xl border border-border bg-surface p-4">
            <dt className="mt-1 text-[13px] text-muted-foreground">{t(lang, "wo.finish.skipped")}</dt>
            <dd className="font-display text-[26px] font-extrabold leading-tight text-foreground">
              {stats.missed > 0 ? stats.missed : t(lang, "wo.finish.none")}
            </dd>
          </div>
        </dl>
        {stats.optionalSkipped > 0 && <p className="text-[13px] text-muted-foreground">{t(lang, "wo.finish.optNote")}</p>}
      </div>
      <div className="flex-none px-5 pt-3 pb-[max(22px,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[58px] w-full rounded-2xl bg-brand-solid px-4 text-[17px] font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {t(lang, "wo.finish.back")}
        </button>
      </div>
    </div>
  );
}
