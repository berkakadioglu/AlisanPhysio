"use client";

/** "Earlier programs": the months before this one, each with a picture and its days. */
import Link from "next/link";
import Still from "@/components/deck/still";
import Sheet from "@/components/sheet";
import { t, type Lang } from "@/lib/i18n";
import type { ProgramPage } from "@/lib/program-home-data";
import { monthName } from "@/lib/week";
import { youtubeListThumb } from "@/lib/youtube";
import LinkPulse from "./link-pulse";

export default function EarlierSheet({
  lang,
  base,
  programs,
  year,
  onClose,
}: {
  lang: Lang;
  base: string;
  programs: ProgramPage["earlier"];
  /** The year of the month on the page: another year is written out. */
  year: string;
  onClose: () => void;
}) {
  return (
    <Sheet title={t(lang, "home.earlier")} closeLabel={t(lang, "deck.close")} onClose={onClose}>
      <ul data-twa-earlier>
        {programs.map((program) => (
          <li key={program.id} className="border-b border-border last:border-0">
            <Link
              href={`${base}/${program.id}`}
              className="block rounded-xl focus-visible:outline-2 focus-visible:outline-brand"
            >
              <LinkPulse className="flex min-h-[76px] items-center gap-3.5 py-3">
                <span className="relative block h-[54px] w-[84px] flex-none overflow-hidden rounded-[10px] bg-video-tile">
                  {program.picture ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={youtubeListThumb(program.picture)} alt="" loading="lazy" className="size-full object-cover" />
                  ) : (
                    <Still videoId={null} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold text-foreground">
                    {monthName(lang, program.monthStart)}
                    {program.monthStart.slice(0, 4) !== year && ` ${program.monthStart.slice(0, 4)}`}
                  </span>
                  <span className="block text-[14.5px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
                    {program.days.join(", ")}
                  </span>
                </span>
              </LinkPulse>
            </Link>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
