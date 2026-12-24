"use client";

import { useI18n } from "@/app/i18n-provider";

/**
 * The switch "Daily routine" under a day's title. Under it, when the routine is
 * one exercise with only a text, a quiet way to one from the saved days.
 */
export default function DailySwitch({
  on,
  text,
  written = null,
  onChange,
  onUseSaved,
}: {
  on: boolean;
  /** What it means for this day right now. */
  text: string;
  written?: string | null;
  onChange: (on: boolean) => void;
  /** Left out when there is nothing to pick from. */
  onUseSaved?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => onChange(!on)}
        data-twa-daily
        className={`flex min-h-16 w-full items-center gap-4 rounded-2xl border px-4 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
          on ? "border-brand bg-brand-tint" : "border-border hover:border-brand/40"
        }`}
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-foreground">{t("ed.daily.title")}</span>
          <span className="block text-sm leading-snug text-muted-foreground">{text}</span>
        </span>
        <span
          aria-hidden
          className={`flex h-7 w-12 flex-none items-center rounded-full p-1 transition-colors ${on ? "bg-brand" : "bg-subtle-foreground/60"}`}
        >
          <span className={`h-5 w-5 rounded-full bg-surface transition-transform motion-reduce:transition-none ${on ? "translate-x-5" : ""}`} />
        </span>
      </button>
      {written && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 pl-4 text-sm text-muted-foreground">
          <p className="min-w-0 flex-1 basis-60">{written}</p>
          {onUseSaved && (
            <button
              type="button"
              onClick={onUseSaved}
              className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-foreground transition hover:border-brand/40 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              {t("ed.daily.useSaved")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
