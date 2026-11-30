/**
 * The programme view's day cards (a programme with 2+ days): the list screen's
 * "Which day today?" cards and the compact "Other days" cards at the end of a
 * day screen. One card = one real button: "Day N", the day title and ONE
 * status line ("Last done …", "In progress" with a thin bar, "Not done yet").
 * No exercise counts, no totals. The status line keeps its height before the
 * phone's storage is read (it is empty then), so nothing moves afterwards.
 * No hooks: server and client.
 */
import { Check, ChevronRight } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { DayCardStatus } from "@/lib/day-list";
import { lastDoneText } from "@/components/workout/workout-text";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

export function DayCard({
  lang,
  index,
  title,
  status,
  now,
  compact = false,
  onOpen,
  cardRef,
}: {
  lang: Lang;
  /** 0-based; the card says "Day <index + 1>". */
  index: number;
  title: string;
  status: DayCardStatus;
  /** The workout clock ("Last done today / Monday / 12 Nov"). */
  now: number;
  /** "Other days": a little smaller. */
  compact?: boolean;
  onOpen: () => void;
  cardRef?: (el: HTMLButtonElement | null) => void;
}) {
  const label = t(lang, "prog.day", { n: index + 1 });
  // An untitled day is already called "Day N": no second "Day N" above it.
  const showLabel = title.trim().toLocaleLowerCase(lang) !== label.toLocaleLowerCase(lang);
  const running = status.kind === "running";
  return (
    <button
      ref={cardRef}
      type="button"
      onClick={onOpen}
      className={`flex w-full items-center gap-3 rounded-2xl border bg-surface py-3.5 pl-4 pr-3.5 text-left text-foreground transition hover:border-brand/40 ${FOCUS} ${
        compact ? "min-h-[76px]" : "min-h-[88px]"
      } ${running ? "border-brand" : "border-border"}`}
      data-twa-day-card={index + 1}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {showLabel && <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">{label}</span>}
        <span
          className={`break-words font-bold leading-tight [overflow-wrap:anywhere] ${compact ? "text-[17px]" : "text-lg"}`}
        >
          {title}
        </span>
        <StatusLine lang={lang} status={status} now={now} />
      </span>
      <ChevronRight aria-hidden className="h-5 w-5 flex-none text-muted-foreground" />
    </button>
  );
}

/** One line, always the same height (empty until the phone's storage was read). */
function StatusLine({ lang, status, now }: { lang: Lang; status: DayCardStatus; now: number }) {
  const running = status.kind === "running";
  return (
    <span
      className={`flex h-5 min-w-0 items-center gap-1.5 text-sm leading-5 ${running ? "font-semibold text-brand" : "text-muted-foreground"}`}
      data-twa-day-status={status.kind}
    >
      {status.kind === "running" ? (
        <>
          <span aria-hidden className="h-2 w-2 flex-none rounded-full bg-brand" />
          <span className="flex-none">{t(lang, "view.inProgress")}</span>
          {/* The strip's fraction, as a thin bar on the same line (no numbers). */}
          <span aria-hidden className="ml-1 h-1 min-w-8 max-w-28 flex-1 overflow-hidden rounded-full bg-border">
            <span
              className="block h-full rounded-full bg-brand"
              style={{ width: `${Math.round(status.fraction * 100)}%` }}
            />
          </span>
        </>
      ) : status.kind === "last" ? (
        <>
          <Check aria-hidden strokeWidth={2.6} className="h-4 w-4 flex-none" />
          <span className="min-w-0 truncate">{lastDoneText(lang, status.entry, now)}</span>
        </>
      ) : status.kind === "never" ? (
        <span className="min-w-0 truncate">{t(lang, "view.notDoneYet")}</span>
      ) : null}
    </span>
  );
}
