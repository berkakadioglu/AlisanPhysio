import { daysCount, formatMonth, t, type Lang } from "@/lib/i18n";
import type { ProgramReview } from "@/lib/types";

/**
 * Read-only staff view of a user's submitted monthly reviews (newest first).
 * Pure presentational — renders inside the admin detail server component.
 */
export default function ProgramReviewsList({
  reviews,
  lang,
}: {
  reviews: ProgramReview[];
  lang: Lang;
}) {
  return (
    <div className="space-y-2">
      {reviews.map((r) => {
        const programs = (r.programs_done ?? []).map((p) => p.title).filter(Boolean);
        const hard = (r.hard_exercises ?? []).map((e) => e.name).filter(Boolean);
        return (
          <div
            key={r.id}
            className="rounded-[18px] bg-pill px-4 py-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-[17px] font-bold text-foreground">
                {r.programs ? formatMonth(r.programs.month_start_date, lang) : t(lang, "review.heading")}
              </p>
              {r.days_attended != null && (
                <span className="text-[15px] text-muted-foreground">
                  {t(lang, "review.daysLabel")}: {daysCount(lang, r.days_attended)}
                </span>
              )}
            </div>

            <dl className="mt-2 space-y-2 text-[15px]">
              <Row label={t(lang, "review.programsLabel")}>
                {programs.length > 0 ? programs.join(", ") : t(lang, "review.nonePicked")}
              </Row>
              <Row label={t(lang, "review.hardLabel")}>
                {hard.length > 0 ? hard.join(", ") : t(lang, "review.nonePicked")}
              </Row>
              {r.note && <Row label={t(lang, "review.noteLabel")}>{r.note}</Row>}
            </dl>
          </div>
        );
      })}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
      <dt className="w-40 flex-none text-muted-foreground">
        {label}
      </dt>
      <dd className="flex-1 text-foreground">{children}</dd>
    </div>
  );
}
