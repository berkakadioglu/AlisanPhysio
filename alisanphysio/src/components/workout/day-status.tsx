/**
 * What sits under the day heading of the programme list:
 * - "Training now?" with a full-width Start workout and "Last done …",
 * - "A workout is running on <day>. Go back to it" (the other days),
 * - the "<Day> done" card after Finish (this visit only): a check disc, the
 *   summary, "Tell Alişan" (WhatsApp, only when a number is set) and "Start
 *   this day again",
 * - the one-exercise day's "Last done …" line.
 * No hooks: server and client. `number` defaults to COACH_WHATSAPP (tests
 * pass one).
 */
import { Check } from "lucide-react";
import WhatsAppIcon from "@/components/whatsapp-icon";
import { t, type Lang } from "@/lib/i18n";
import { COACH_WHATSAPP, coachWhatsAppUrl } from "@/lib/brand";
import type { WorkoutLogEntry } from "@/lib/workout";
import { doneMessage, doneSummary } from "./workout-text";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const START_BUTTON = `mt-0.5 flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-[14px] bg-brand-solid px-4 text-[17px] font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover ${FOCUS}`;
const MUTED_LINK = `inline-flex min-h-11 items-center self-start text-sm font-semibold text-muted-foreground underline underline-offset-[3px] ${FOCUS}`;

export function TrainingNow({
  lang,
  onStart,
  lastDone,
}: {
  lang: Lang;
  onStart: () => void;
  /** "Last done Monday · 41 min" (after mount, from the log), or null. */
  lastDone: string | null;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl bg-brand-tint p-4" data-twa-now>
      <p className="font-display text-[19px] font-extrabold leading-tight text-foreground">{t(lang, "wo.now.title")}</p>
      <p className="text-[15px] leading-normal text-foreground">{t(lang, "wo.now.body")}</p>
      <button type="button" onClick={onStart} className={START_BUTTON}>
        <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
          <path d="M8 5v14l11-7z" />
        </svg>
        {t(lang, "wo.start")}
      </button>
      {lastDone && <p className="text-center text-[13px] text-muted-foreground">{lastDone}</p>}
    </div>
  );
}

export function BusyLine({ lang, dayTitle, onGo }: { lang: Lang; dayTitle: string; onGo: () => void }) {
  return (
    <p className="text-sm leading-[1.45] text-muted-foreground" data-twa-busy>
      {t(lang, "wo.busy", { day: dayTitle })}{" "}
      <button
        type="button"
        onClick={onGo}
        className={`inline-flex min-h-11 items-center align-middle text-sm font-bold text-foreground underline underline-offset-[3px] ${FOCUS}`}
      >
        {t(lang, "wo.busyGo")}
      </button>
    </p>
  );
}

export function DoneCard({
  lang,
  entry,
  dayTitle,
  onAgain,
  number = COACH_WHATSAPP,
}: {
  lang: Lang;
  entry: WorkoutLogEntry;
  dayTitle: string;
  /** "Start this day again" (none on a one-exercise day, or while another day runs). */
  onAgain?: () => void;
  number?: string;
}) {
  const url = coachWhatsAppUrl(doneMessage(lang, entry), number);
  return (
    // Focusable: focus lands here after Finish (the strip's button is gone).
    <div
      tabIndex={-1}
      className="flex flex-col gap-3 rounded-2xl bg-brand-tint p-4 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      data-twa-done
    >
      <div className="flex items-center gap-3.5">
        <span aria-hidden className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-brand text-background">
          <Check strokeWidth={2.6} className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words font-display text-xl font-extrabold leading-tight text-foreground [overflow-wrap:anywhere]">
            {t(lang, "wo.done.title", { day: dayTitle })}
          </p>
          <p className="mt-0.5 text-sm leading-[1.4] text-muted-foreground">{doneSummary(lang, entry)}</p>
        </div>
      </div>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border bg-surface text-[15px] font-bold text-foreground ${FOCUS}`}
        >
          <WhatsAppIcon className="h-[18px] w-[18px]" />
          {t(lang, "wo.done.tell")}
        </a>
      )}
      {onAgain && (
        <button type="button" onClick={onAgain} className={MUTED_LINK}>
          {t(lang, "wo.done.again")}
        </button>
      )}
    </div>
  );
}

export function LastDoneLine({ text }: { text: string }) {
  return <p className="text-[13px] text-muted-foreground">{text}</p>;
}
