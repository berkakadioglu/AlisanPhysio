import Link from "next/link";
import { formatMonth, t, type Lang } from "@/lib/i18n";
import type { Bucket } from "@/lib/month";
import type { ClientProgram, ProgramDay } from "@/lib/types";
import { titleIsMonth, trainingDays, type ExerciseWithVideo } from "@/lib/program-detail";
import { viewDaysFromTraining } from "@/lib/programme-view";
import { dayIndexFromParam } from "@/lib/share-link";
import ProgrammeView from "@/components/programme-view/programme-view";
import ReviewAction from "../review-action";

const BADGE: Record<Bucket, { key: string; className: string }> = {
  current: { key: "dash.thisMonth", className: "bg-brand-tint text-brand" },
  upcoming: { key: "bucket.upcoming", className: "bg-pill text-muted-foreground" },
  past: { key: "bucket.past", className: "bg-pill text-subtle-foreground" },
};

/**
 * One programme's detail page. Shared by the client's own programme route and the
 * staff "view as client" preview; `readOnly` hides the review action and `base`
 * sets the back link. The notes, day tabs and exercise list are THE programme
 * view (components/programme-view), the same one the private link page shows.
 */
export default function ProgrammeDetailContent({
  lang,
  program,
  items,
  dayList,
  badge,
  reviewed,
  reviewable,
  base,
  readOnly,
  dayParam,
}: {
  lang: Lang;
  program: ClientProgram;
  items: ExerciseWithVideo[];
  dayList: ProgramDay[];
  badge: Bucket;
  reviewed: boolean;
  reviewable: boolean;
  base: string;
  readOnly: boolean;
  /** ?day=N from the URL (1-based day number). */
  dayParam?: string | string[];
}) {
  const badgeStyle = BADGE[badge];
  const days = viewDaysFromTraining(trainingDays(dayList, items, lang), lang).filter((day) => day.exercises.length > 0);
  const monthLabel = formatMonth(program.month_start_date, lang);
  const monthOnlyTitle = titleIsMonth(program.title, program.month_start_date);

  return (
      <main id="main-content" className="mx-auto min-w-0 max-w-4xl">
        <Link
          href={base}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-brand"
        >
          <span aria-hidden>←</span> {t(lang, "prog.back")}
        </Link>

        <p className="mt-3 text-xs font-bold uppercase tracking-[0.16em] text-brand">{t(lang, "dash.programmeEyebrow")}</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 break-words font-display text-2xl font-extrabold leading-tight tracking-tight text-foreground [overflow-wrap:anywhere] sm:text-3xl">
            {monthOnlyTitle ? monthLabel : program.title}
          </h1>
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${badgeStyle.className}`}
          >
            {t(lang, badgeStyle.key)}
          </span>
        </div>
        {!monthOnlyTitle && <p className="mt-2 text-base text-muted-foreground">{monthLabel}</p>}

        <ProgrammeView
          key={program.id}
          lang={lang}
          notes={program.notes}
          days={days}
          initialDay={dayIndexFromParam(dayParam, days.length)}
          // Staff "view as client" keeps the workout in memory only (never in the browser's storage).
          workoutScope={readOnly ? null : program.id}
          beforeDays={
            !readOnly && reviewable && items.length > 0 ? (
              // Keyed: a server element handed to the client view (React warns otherwise).
              <div key="review" className="mt-6">
                <ReviewAction
                  programId={program.id}
                  monthStartDate={program.month_start_date}
                  reviewed={reviewed}
                  lang={lang}
                  block
                />
              </div>
            ) : null
          }
        />
      </main>
  );
}
