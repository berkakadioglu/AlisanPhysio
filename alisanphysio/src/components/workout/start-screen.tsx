"use client";

/**
 * START screen of workout mode: the day, what comes first, three short lines
 * on how it works, and a docked Start (which starts a new session).
 */
import { X } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay } from "@/lib/programme-view";
import { Thumb } from "./workout-parts";

export default function StartScreen({
  lang,
  day,
  onClose,
  onBegin,
}: {
  lang: Lang;
  day: ViewDay;
  onClose: () => void;
  onBegin: () => void;
}) {
  const first = day.exercises[0];
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 flex-none items-center px-2">
        <button
          type="button"
          onClick={onClose}
          aria-label={t(lang, "wo.closeStart")}
          className="flex size-11 items-center justify-center rounded-full text-foreground transition hover:bg-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <X aria-hidden className="size-[22px]" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto overscroll-contain px-5 pt-1 pb-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">{t(lang, "wo.eyebrow")}</p>
          <h1 className="mt-1.5 break-words font-display text-4xl font-extrabold leading-[1.05] tracking-[-0.02em] text-foreground [overflow-wrap:anywhere]">
            {day.title}
          </h1>
          <p className="mt-2 text-[15px] text-muted-foreground">{t(lang, "wo.startSub")}</p>
        </div>

        {first && (
          <section>
            <p className="mb-2.5 text-[13px] font-bold text-foreground">{t(lang, "wo.firstUp")}</p>
            <div className="flex items-center gap-3">
              <Thumb videoId={first.videoId} className="h-[63px] w-28 rounded-[10px]" />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="break-words text-base font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
                  {first.name}
                </span>
                {first.dose && <span className="text-sm font-bold tabular-nums text-brand">{first.dose}</span>}
              </span>
            </div>
          </section>
        )}

        <ul className="flex flex-col gap-2.5 border-t border-border pt-4">
          {(["wo.how1", "wo.how2", "wo.how3"] as const).map((key) => (
            <li key={key} className="flex gap-2.5 text-[15px] leading-[1.45] text-foreground">
              <span aria-hidden className="mt-2 size-1.5 flex-none rounded-full bg-brand" />
              {t(lang, key)}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex-none border-t border-border px-5 pt-3 pb-[max(22px,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={onBegin}
          className="min-h-[58px] w-full rounded-2xl bg-brand-solid px-4 text-[17px] font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {t(lang, "wo.begin")}
        </button>
      </div>
    </div>
  );
}
