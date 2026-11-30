/**
 * A day screen's sticky bar (a programme with 2+ days, browse mode): "‹ All
 * days" (a 44 px button) and the day title. The title only shows once the
 * day heading has scrolled out of view, so it never repeats the heading
 * right under it; it is aria-hidden (the heading is there for screen
 * readers). Workout mode replaces this bar with the strip (its own "‹").
 * No hooks: the view measures it (--twa-sticky-h) and decides `showTitle`.
 */
import type { Ref } from "react";
import { ChevronLeft } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";

export default function DayBar({
  lang,
  title,
  showTitle,
  onAllDays,
  barRef,
  className,
}: {
  lang: Lang;
  title: string;
  /** The day heading is out of view. */
  showTitle: boolean;
  onAllDays: () => void;
  barRef?: Ref<HTMLElement>;
  /** The bleed through the page padding (the link page's gutters). */
  className: string;
}) {
  return (
    <nav
      ref={barRef}
      aria-label={t(lang, "prog.days")}
      // Fully opaque: nothing of the row scrolling underneath may show through.
      className={`sticky top-0 z-20 flex min-h-[52px] items-center gap-1 border-b border-border bg-background ${className}`}
      data-twa-day-bar
    >
      <button
        type="button"
        onClick={onAllDays}
        className="-ml-2 inline-flex min-h-11 flex-none items-center gap-1 rounded-lg px-2 text-[15px] font-bold text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <ChevronLeft aria-hidden strokeWidth={2.2} className="h-[18px] w-[18px]" />
        {t(lang, "view.allDays")}
      </button>
      <span
        aria-hidden
        className={`flex min-w-0 flex-1 items-center gap-1 text-[15px] font-bold text-foreground motion-safe:transition-opacity motion-safe:duration-150 ${
          showTitle ? "opacity-100" : "opacity-0"
        }`}
        data-twa-bar-title={showTitle ? "shown" : "hidden"}
      >
        <span className="flex-none text-muted-foreground">·</span>
        <span className="min-w-0 truncate pl-1">{title}</span>
      </span>
    </nav>
  );
}
