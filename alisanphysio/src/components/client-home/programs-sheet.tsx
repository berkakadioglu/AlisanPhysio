"use client";

/** Every program of the client, the newest month first: behind "Programs" and behind the menu's first row. */
import Link from "next/link";
import Still from "@/components/deck/still";
import Sheet from "@/components/sheet";
import { t, workoutsCount, type Lang } from "@/lib/i18n";
import { programName } from "@/lib/month-programs";
import type { ProgramListItem } from "@/lib/program-home-data";
import { counts, workoutDays } from "@/lib/workout-days";
import { youtubeListThumb } from "@/lib/youtube";
import { readOutbox } from "@/components/workout/workout-storage";
import LinkPulse from "./link-pulse";

export function ProgramPicture({ videoId, className }: { videoId: string | null; className: string }) {
  return (
    <span aria-hidden className={`relative block flex-none overflow-hidden bg-video-tile ${className}`}>
      {videoId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={youtubeListThumb(videoId)} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <Still videoId={null} />
      )}
    </span>
  );
}

/** Finished on this phone and not on the account yet. The sheet only opens with a tap, so the phone can be read. */
function waitingHere(client: string | null, programs: readonly ProgramListItem[]): Map<string, number> {
  const out = new Map<string, number>();
  if (!client) return out;
  const days = Object.fromEntries(programs.map((p) => [p.id, p.days]));
  for (const item of readOutbox(client) ?? []) {
    if (item.kind !== "workout" || !counts({ program: item.program, dayNumber: item.entry.dayNumber, dayTitle: item.entry.dayTitle }, days)) continue;
    out.set(item.program, (out.get(item.program) ?? 0) + 1);
  }
  return out;
}

export default function ProgramsSheet({
  lang,
  base,
  programs,
  open,
  client,
  onClose,
}: {
  lang: Lang;
  base: string;
  programs: readonly ProgramListItem[];
  /** The program on the page. */
  open: string | null;
  /** Whose phone it is; null in the staff preview. */
  client: string | null;
  onClose: () => void;
}) {
  const here = waitingHere(client, programs);
  return (
    <Sheet title={t(lang, "programs.mine")} closeLabel={t(lang, "deck.close")} onClose={onClose}>
      <ul data-twa-programs>
        {programs.map((program) => {
          const workouts = program.workouts === null ? null : program.workouts + (here.get(program.id) ?? 0);
          const amount =
            workouts === null
              ? null
              : workouts > 0
                ? program.now
                  ? t(lang, "programs.sofar", { workouts: workoutsCount(lang, workouts) })
                  : workoutsCount(lang, workouts)
                : program.now
                  ? t(lang, "programs.none")
                  : null;
          return (
            <li key={program.id} className="border-t border-border first:border-0">
              <Link
                href={program.now ? base : `${base}/${program.id}`}
                aria-current={program.id === open ? "page" : undefined}
                onClick={program.id === open ? onClose : undefined}
                className="block rounded-xl focus-visible:outline-2 focus-visible:outline-brand"
              >
                <LinkPulse className="flex min-h-20 items-center gap-3.5 py-3">
                  <ProgramPicture videoId={program.picture} className="h-14 w-[88px] rounded-xl" />
                  <span className="min-w-0 flex-1 text-[14.5px] leading-snug text-muted-foreground">
                    <span className="block text-[16.5px] font-bold leading-tight text-foreground">
                      {programName(lang, program.monthStart, program.until, "")}
                    </span>
                    <span className="block [overflow-wrap:anywhere]">{workoutDays(program.days).map((day) => day.title).join(", ")}</span>
                    {amount && <span className="block">{amount}</span>}
                  </span>
                  {program.now && (
                    <span className="flex-none rounded-[9px] bg-play-badge px-[9px] py-[3px] text-[13px] font-bold text-play-badge-fg">{t(lang, "programs.now")}</span>
                  )}
                </LinkPulse>
              </Link>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
