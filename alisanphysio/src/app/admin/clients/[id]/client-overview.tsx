"use client";

/**
 * The client page's two columns: the programs with what Alişan can do with the
 * chosen one, and the training of its month beside it.
 */
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { DESK_HEADING, DESK_SMALL, DESK_SMALL_MAIN } from "@/app/admin/desk-styles";
import { putBackExercise, skipExercise, type DeskResult } from "@/app/admin/pain-reports/actions";
import ShareButton from "@/app/admin/share-dialog";
import { useToast } from "@/app/toast";
import LinkPulse from "@/components/client-home/link-pulse";
import Still from "@/components/deck/still";
import { LevelBars } from "@/components/pain/pain-parts";
import ProgramExportButton from "@/components/program-export-button";
import MonthGrid from "@/components/training/month-grid";
import type { LeftOutRow, ProgramOnPage } from "@/lib/client-page-data";
import { perDay, totals } from "@/lib/client-training";
import { exercisesCount, monthShort, t, workoutsCount, type Lang } from "@/lib/i18n";
import { programName, untilText } from "@/lib/month-programs";
import type { PainLevel } from "@/lib/pain";
import type { TrainingRecords } from "@/lib/records-data";
import { monthText, type DailyCheck } from "@/lib/daily";
import type { ShareState } from "@/lib/share-state";
import { dailyDay, workoutDays } from "@/lib/workout-days";
import { copyMonth, newProgramHref } from "@/lib/shelf";
import { addDays, durationText, monthName } from "@/lib/week";
import { nextMonthISO } from "@/lib/month";

const TAP = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const ROW = "flex min-h-[66px] items-center gap-3.5 border-t border-border py-2.5 first:border-t-0";

export interface OverviewProgram extends ProgramOnPage {
  /** The day a newer program of the same month took over; null = it is still that month's. */
  until: string | null;
  share: ShareState;
}
export interface OverviewReport {
  id: string;
  name: string;
  picture: string | null;
  level: PainLevel;
  when: string;
}

export default function ClientOverview({
  lang,
  client,
  programs,
  home,
  today,
  training,
  daily,
  leftOut,
  reports,
}: {
  lang: Lang;
  client: { id: string; name: string | null; firstName: string; lang: Lang };
  /** Oldest first. */
  programs: OverviewProgram[];
  /** The program the client trains with now. */
  home: string | null;
  /** The client's own day. */
  today: string;
  /** Null for a staff account: their own training is not recorded. */
  training: TrainingRecords | null;
  /** On which days the daily routine was done. */
  daily: readonly DailyCheck[];
  leftOut: LeftOutRow[];
  reports: OverviewReport[];
}) {
  const current = `${today.slice(0, 7)}-01`;
  const first = programs.find((p) => p.id === home) ?? programs.at(-1) ?? null;
  // An older program can still be the one in use: then the month is this one.
  const [chosen, setChosen] = useState({
    id: first?.id ?? null,
    month: first && first.monthStart > current ? first.monthStart : current,
  });
  const program = programs.find((p) => p.id === chosen.id) ?? first;
  const month = chosen.month;
  const name = monthName(lang, month);

  // The newest programs stand on the right: start there.
  const strip = useRef<HTMLUListElement>(null);
  useEffect(() => {
    strip.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, []);

  const lastDay = addDays(nextMonthISO(month), -1);
  const inMonth = (training?.workouts ?? []).filter((w) => w.day >= month && w.day <= lastDay);
  const sum = totals(inMonth, month, lastDay);
  const days = program ? workoutDays(program.days) : [];
  const routine = program && dailyDay(program.days);
  const times = program ? perDay(inMonth, program.id, days.map((d) => d.title)) : [];
  const often = (n: number) =>
    month === current
      ? t(lang, n === 0 ? "client.notYet" : n === 1 ? "client.once" : "client.times", { n })
      : t(lang, n === 0 ? "client.notIn" : n === 1 ? "client.onceIn" : "client.timesIn", { n, month: name });
  const copyTo = program && copyMonth(program.monthStart, programs.map((p) => p.monthStart), new Date(`${today}T12:00:00Z`));

  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
      <div className="min-w-0 space-y-8">
        <section aria-labelledby="twa-client-programs">
          <h2 id="twa-client-programs" className={`mb-2.5 ${DESK_HEADING}`}>
            {t(lang, "client.programs")}
          </h2>
          {programs.length === 0 && <p className="mb-2.5 text-muted-foreground">{t(lang, "client.noPrograms")}</p>}
          <ul ref={strip} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 pt-1 [scrollbar-width:none] sm:mx-0 sm:px-1" data-twa-covers>
            {programs.map((p) => (
              <li key={p.id} className="flex-none">
                <button
                  type="button"
                  aria-pressed={p === program}
                  onClick={() => setChosen({ id: p.id, month: p.monthStart })}
                  className={`relative isolate block h-[76px] w-[114px] overflow-hidden rounded-[14px] text-left transition active:scale-[.98] motion-reduce:transform-none ${TAP} ${
                    p === program ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : ""
                  }`}
                >
                  <span aria-hidden className="absolute inset-0 -z-20">
                    <Still videoId={p.picture} />
                  </span>
                  <span aria-hidden className="twa-card-shade absolute inset-0 -z-10" />
                  <span className="absolute inset-x-2.5 bottom-2 font-display text-base font-extrabold leading-tight text-video-tile-fg">
                    <span aria-hidden className="block">
                      {monthShort(lang, p.monthStart)}
                    </span>
                    {p.until && (
                      <span aria-hidden className="block font-sans text-[12px] font-semibold leading-[1.15]" data-twa-until>
                        {untilText(lang, p.until)}
                      </span>
                    )}
                    <span className="sr-only">{programName(lang, p.monthStart, p.until, "")}</span>
                  </span>
                </button>
              </li>
            ))}
            <li className="flex-none">
              <Link
                href={newProgramHref(client.id, null)}
                className={`flex h-[76px] w-[114px] flex-col items-center justify-center gap-0.5 rounded-[14px] bg-pill text-center text-[14px] font-semibold leading-tight text-foreground transition active:scale-[.98] motion-reduce:transform-none ${TAP}`}
              >
                <LinkPulse className="flex flex-col items-center gap-0.5">
                  <Plus aria-hidden className="size-5" />
                  {t(lang, "admin.newProgram")}
                </LinkPulse>
              </Link>
            </li>
          </ul>
          {program && copyTo && (
            <div key={program.id} className="mt-3" data-twa-program-actions={program.monthStart}>
              <p className="mb-2 text-[15px] text-muted-foreground [overflow-wrap:anywhere]">
                {program.until ? `${program.title}, ${untilText(lang, program.until)}` : program.title}
              </p>
              <div className="flex flex-wrap gap-2">
                <Link href={`/admin/clients/${client.id}/programs/${program.id}/edit`} className={DESK_SMALL_MAIN} data-twa-edit>
                  <LinkPulse>{t(lang, "client.edit", { month: monthName(lang, program.monthStart) })}</LinkPulse>
                </Link>
                <Link href={newProgramHref(client.id, copyTo, { copyFrom: program.id })} className={DESK_SMALL}>
                  <LinkPulse>{t(lang, "client.copyTo", { month: monthName(lang, copyTo) })}</LinkPulse>
                </Link>
                <ShareButton
                  className={DESK_SMALL}
                  target={{
                    programId: program.id,
                    kind: "client",
                    title: program.title,
                    monthStart: program.monthStart,
                    clientName: client.name,
                    defaultLang: client.lang,
                  }}
                  initial={program.share}
                />
                <ProgramExportButton mode="program" id={program.id} align="left" className={DESK_SMALL} />
                <Link href={`/admin/clients/${client.id}/view/${program.id}`} className={DESK_SMALL}>
                  <LinkPulse>{t(lang, "admin.viewAsUser")}</LinkPulse>
                </Link>
              </div>
            </div>
          )}
        </section>

        {training && (
          <section aria-labelledby="twa-client-training" data-twa-training>
            <h2 id="twa-client-training" className={`mb-1.5 ${DESK_HEADING}`}>
              {t(lang, "client.training", { month: name })}
            </h2>
            {training.ready ? (
              <>
                <p className="mb-3 text-foreground">
                  {sum.workouts > 0
                    ? t(lang, "client.summary", {
                        workouts: workoutsCount(lang, sum.workouts),
                        exercises: exercisesCount(lang, sum.exercises),
                        time: durationText(lang, sum.seconds),
                      })
                    : t(lang, "client.noTraining", { month: name })}
                </p>
                <MonthGrid lang={lang} month={month} trained={inMonth.map((w) => w.day)} opened={training.opens} today={today} />
                <p className="mt-3 text-[14.5px] text-muted-foreground">{t(lang, "client.outlined")}</p>
              </>
            ) : (
              <p className="text-muted-foreground">{t(lang, "client.notRecording")}</p>
            )}
          </section>
        )}
      </div>

      <div className="min-w-0 space-y-8">
        {program && program.days.length > 0 && (
          <section aria-labelledby="twa-client-days" data-twa-client-days>
            <h2 id="twa-client-days" className={`mb-1 ${DESK_HEADING}`}>
              {t(lang, "client.days")}
            </h2>
            <ul>
              {days.map((day, i) => (
                <Row key={i} picture={day.picture} title={day.title}>
                  {training?.ready && often(times[i].times)}
                </Row>
              ))}
              {routine && (
                <Row picture={routine.picture} title={t(lang, "daily.title")}>
                  {training?.ready && monthText(lang, daily, month, today)}
                </Row>
              )}
            </ul>
          </section>
        )}
        {program && home && leftOut.length > 0 && <LeftOut lang={lang} programId={home} rows={leftOut} firstName={client.firstName} />}
        {reports.length > 0 && (
          <section aria-labelledby="twa-client-pain" data-twa-client-pain>
            <h2 id="twa-client-pain" className={`mb-1 ${DESK_HEADING}`}>
              {t(lang, "reports.title")}
            </h2>
            <ul>
              {reports.map((r) => (
                <li key={r.id} className="border-t border-border first:border-t-0">
                  <Link href={`/admin/pain-reports?client=${client.id}&report=${r.id}`} className={`-mx-2 block rounded-[14px] px-2 transition hover:bg-pill ${TAP}`}>
                    <LinkPulse className="flex min-h-[66px] items-center gap-3.5 py-2.5">
                      <Picture videoId={r.picture} />
                      <span className="min-w-0 flex-1 leading-snug">
                        <span className="block font-semibold text-foreground [overflow-wrap:anywhere]">{r.name}</span>
                        <span className="block text-[15px] text-muted-foreground">
                          {t(lang, `pain.${r.level}`)}, {r.when}
                        </span>
                      </span>
                      <LevelBars level={r.level} />
                    </LinkPulse>
                  </Link>
                </li>
              ))}
            </ul>
            <Link href={`/admin/pain-reports?client=${client.id}`} className={`mt-1 inline-flex min-h-11 items-center font-semibold text-brand ${TAP}`}>
              <LinkPulse>{t(lang, "client.allPain")}</LinkPulse>
            </Link>
          </section>
        )}
      </div>
    </div>
  );
}

function Picture({ videoId, off }: { videoId: string | null; off?: boolean }) {
  return (
    <span aria-hidden className={`h-11 w-[58px] flex-none overflow-hidden rounded-[9px] ${off ? "opacity-40 grayscale" : ""}`}>
      <Still videoId={videoId} lazy />
    </span>
  );
}

function Row({ picture, title, off, children, action }: { picture: string | null; title: string; off?: boolean; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <li className={ROW}>
      <Picture videoId={picture} off={off} />
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block font-semibold text-foreground [overflow-wrap:anywhere]">{title}</span>
        {children && <span className="block text-[15px] text-muted-foreground">{children}</span>}
      </span>
      {action}
    </li>
  );
}

/** Not touched in 3 of the last 4 workouts of its day: Alişan can take it out for the month. */
function LeftOut({ lang, programId, rows, firstName }: { lang: Lang; programId: string; rows: LeftOutRow[]; firstName: string }) {
  const toast = useToast();
  const [busy, start] = useTransition();
  const run = (action: () => Promise<DeskResult>) =>
    start(async () => {
      const result = await action().catch(() => ({ ok: false }));
      if (!result.ok) toast.error(t(lang, "reports.failed"));
    });
  return (
    <section aria-labelledby="twa-left-out" aria-busy={busy || undefined} data-twa-left-out>
      <h2 id="twa-left-out" className={`mb-1 ${DESK_HEADING}`}>
        {t(lang, "client.leftOut")}
      </h2>
      <ul>
        {rows.map(({ key, name, picture, n, of, adjustment }) => (
          <Row
            key={key}
            picture={picture}
            title={name}
            off={adjustment?.kind === "skip"}
            action={
              adjustment ? (
                <button type="button" disabled={busy} onClick={() => run(() => putBackExercise(adjustment.id))} className={DESK_SMALL}>
                  {t(lang, "reports.putBack")}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={t(lang, "client.skipIt", { exercise: name })}
                  onClick={() => run(() => skipExercise({ programId, key, name, reportId: null }))}
                  className={DESK_SMALL}
                >
                  {t(lang, "client.skip")}
                </button>
              )
            }
          >
            {adjustment?.kind === "skip"
              ? t(lang, "client.skipped", { name: firstName })
              : adjustment?.replacement
                ? t(lang, "client.changedTo", { exercise: adjustment.replacement.name })
                : t(lang, "client.leftOutOf", { n, of })}
          </Row>
        ))}
      </ul>
    </section>
  );
}
