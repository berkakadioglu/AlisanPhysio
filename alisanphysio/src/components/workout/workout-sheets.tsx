"use client";

/**
 * The workout's bottom sheets, inside the overlay column over a scrim: Leave,
 * "If it hurts" and All exercises. Each is its own modal dialog (role
 * "dialog", aria-modal); the overlay moves focus into it, keeps Tab inside it
 * (data-twa-workout-sheet) and closes it on Escape or a tap on the scrim.
 */
import { useId, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay } from "@/lib/programme-view";
import type { WorkoutSession } from "@/lib/workout";

export type SheetName = "leave" | "hurt" | "list";

const SOLID =
  "min-h-[54px] w-full rounded-[14px] bg-brand-solid px-4 text-base font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const OUTLINED =
  "min-h-[54px] w-full rounded-[14px] border border-border px-4 text-base font-semibold text-foreground transition hover:border-foreground/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const TITLE = "font-display text-[22px] font-extrabold leading-tight text-foreground";

function Sheet({
  labelledBy,
  sheetRef,
  onClose,
  spacing = "max-h-[85%] gap-3 pt-[22px] pb-[max(26px,env(safe-area-inset-bottom))]",
  children,
}: {
  labelledBy: string;
  sheetRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  /** Height cap, gaps and padding (replaces the default set as a whole). */
  spacing?: string;
  children: ReactNode;
}) {
  return (
    <div className="absolute inset-0 z-30 flex flex-col justify-end">
      <div aria-hidden className="absolute inset-0 bg-scrim" onClick={onClose} />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        data-twa-workout-sheet
        className={`relative flex min-h-0 flex-col rounded-t-[22px] bg-surface px-5 text-foreground shadow-lift outline-none ${spacing}`}
      >
        {children}
      </div>
    </div>
  );
}

export function LeaveSheet({
  lang,
  sheetRef,
  onKeepGoing,
  onLeave,
}: {
  lang: Lang;
  sheetRef: RefObject<HTMLDivElement | null>;
  onKeepGoing: () => void;
  onLeave: () => void;
}) {
  const titleId = useId();
  return (
    <Sheet labelledBy={titleId} sheetRef={sheetRef} onClose={onKeepGoing}>
      <h2 id={titleId} className={TITLE}>
        {t(lang, "wo.leave.title")}
      </h2>
      <p className="mb-1 text-[15px] leading-normal text-muted-foreground">{t(lang, "wo.leave.body")}</p>
      <button type="button" onClick={onKeepGoing} className={SOLID}>
        {t(lang, "wo.leave.keep")}
      </button>
      <button type="button" onClick={onLeave} className={OUTLINED}>
        {t(lang, "wo.leave.go")}
      </button>
    </Sheet>
  );
}

export function HurtSheet({
  lang,
  sheetRef,
  onSkip,
  onBack,
}: {
  lang: Lang;
  sheetRef: RefObject<HTMLDivElement | null>;
  onSkip: () => void;
  onBack: () => void;
}) {
  const titleId = useId();
  return (
    <Sheet labelledBy={titleId} sheetRef={sheetRef} onClose={onBack}>
      <h2 id={titleId} className={TITLE}>
        {t(lang, "wo.hurt.title")}
      </h2>
      <ol className="list-decimal space-y-1 pl-5 text-[15px] leading-relaxed text-foreground marker:font-semibold">
        <li>{t(lang, "wo.hurt.1")}</li>
        <li>{t(lang, "wo.hurt.2")}</li>
        <li>{t(lang, "wo.hurt.3")}</li>
      </ol>
      <button type="button" onClick={onSkip} className={`mt-1 ${SOLID}`}>
        {t(lang, "wo.hurt.skip")}
      </button>
      <button type="button" onClick={onBack} className={OUTLINED}>
        {t(lang, "wo.hurt.back")}
      </button>
    </Sheet>
  );
}

export function ListSheet({
  lang,
  day,
  session,
  sheetRef,
  onJump,
  onClose,
}: {
  lang: Lang;
  day: ViewDay;
  session: WorkoutSession;
  sheetRef: RefObject<HTMLDivElement | null>;
  onJump: (pos: number) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  return (
    <Sheet labelledBy={titleId} sheetRef={sheetRef} onClose={onClose} spacing="max-h-[78%] gap-2 pt-[18px] pb-[max(20px,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="min-w-0 truncate font-display text-xl font-extrabold text-foreground">
          {day.title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t(lang, "wo.close")}
          className="-mr-2.5 flex size-11 flex-none items-center justify-center rounded-full text-foreground focus-visible:outline-2 focus-visible:outline-brand"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <p className="text-[13px] text-muted-foreground">{t(lang, "wo.list.hint")}</p>
      <ol className="min-h-0 overflow-y-auto overscroll-contain">
        {session.queue.map((index, pos) => {
          const status = session.status[index];
          const now = pos === session.pos;
          const finished = status === "done" || status === "skipped";
          const mark = now
            ? t(lang, "wo.mark.now")
            : status === "done"
              ? t(lang, "wo.mark.done")
              : status === "skipped"
                ? t(lang, "wo.mark.skipped")
                : status === "later"
                  ? t(lang, "wo.mark.later")
                  : "";
          return (
            <li key={`${pos}-${index}`} className="border-b border-border last:border-b-0">
              <button
                type="button"
                onClick={() => onJump(pos)}
                aria-current={now ? "step" : undefined}
                className={`flex min-h-12 w-full items-center gap-3 px-0.5 py-1.5 text-left text-[15px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand ${
                  now ? "font-bold text-foreground" : finished ? "text-muted-foreground" : "text-foreground"
                }`}
              >
                <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{day.exercises[index]?.name}</span>
                {mark && (
                  <span className={`flex-none text-xs font-bold ${now ? "text-brand" : "text-muted-foreground"}`}>{mark}</span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}
