"use client";

/** The days of a program as pictures: a tap opens the day's deck. */
import { Check } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { dayPicture, type ViewDay } from "@/lib/programme-view";
import { lastDoneText } from "@/lib/week";
import { youtubeThumb } from "@/lib/youtube";
import Still from "@/components/deck/still";

export interface DayState {
  /** The day has a running workout. */
  running: boolean;
  /** Its newest finished workout. */
  last: { day: string; seconds: number | null } | null;
}

export default function DayCards({
  lang,
  days,
  states,
  today,
  stacked = false,
  onOpen,
}: {
  lang: Lang;
  days: ViewDay[];
  /** Null until the phone's records are read: the status line stays empty, nothing jumps. */
  states: DayState[] | null;
  today: string;
  /** One under the other, sharing the room that is left (the chat). */
  stacked?: boolean;
  onOpen: (dayIndex: number) => void;
}) {
  return (
    <div
      className={stacked ? "flex flex-1 flex-col gap-[7px]" : "grid gap-2 sm:grid-cols-2 lg:grid-cols-3"}
      role="group"
      aria-label={t(lang, "prog.days")}
      data-twa-days
    >
      {days.map((day, i) => {
        const state = states?.[i];
        const picture = dayPicture(day);
        const doneToday = state?.last?.day === today && !state.running;
        const status = !state ? "" : state.running ? t(lang, "days.inProgress") : lastDoneText(lang, state.last, today);
        return (
          <button
            key={i}
            type="button"
            onClick={() => onOpen(i)}
            data-twa-day={i + 1}
            data-twa-running={state?.running || undefined}
            className={`group relative isolate flex flex-col justify-end overflow-hidden rounded-[18px] bg-video-tile px-4 py-3 text-left text-video-tile-fg transition active:scale-[.985] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand motion-reduce:transform-none ${
              stacked ? "max-h-[180px] min-h-[94px] flex-1" : "min-h-[94px] sm:min-h-[150px]"
            } ${
              state?.running ? "outline-3 outline-offset-2 outline-play-badge" : ""
            }`}
          >
            <span aria-hidden className="absolute inset-0 -z-20">
              {picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={youtubeThumb(picture)} alt="" className="size-full object-cover" />
              ) : (
                <Still videoId={null} />
              )}
            </span>
            <span aria-hidden className="twa-card-shade absolute inset-0 -z-10" />
            {doneToday && (
              <span
                aria-hidden
                className="absolute right-3 top-3 grid size-7 place-items-center rounded-full bg-play-badge text-play-badge-fg"
              >
                <Check strokeWidth={3.2} className="size-[18px]" />
              </span>
            )}
            <span className="block pr-9 font-display text-[23px] font-extrabold leading-[1.1] tracking-[-0.015em] [overflow-wrap:anywhere]">
              {day.title}
            </span>
            <span
              className={`block min-h-[21px] text-[14.5px] leading-[1.45] ${state?.running ? "font-semibold text-play-badge" : ""}`}
            >
              {status}
            </span>
          </button>
        );
      })}
    </div>
  );
}

