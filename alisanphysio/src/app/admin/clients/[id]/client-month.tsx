"use client";

/**
 * The month Alişan chose: the bar of months with what is to be written next, the
 * cover with what he can do, and under it what the client did and reported.
 */
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronDown, ChevronRight, Copy, ExternalLink, Eye, FileDown, Loader2, Plus } from "lucide-react";
import DeskMenu, { MENU_ITEM } from "@/app/admin/desk-menu";
import { DESK_SMALL } from "@/app/admin/desk-styles";
import { putBackExercise, skipExercise, type DeskResult } from "@/app/admin/pain-reports/actions";
import ShareButton from "@/app/admin/share-dialog";
import { useToast } from "@/app/toast";
import LinkPulse from "@/components/client-home/link-pulse";
import Still from "@/components/deck/still";
import { LevelBars } from "@/components/pain/pain-parts";
import MonthGrid from "@/components/training/month-grid";
import { useExportDevice } from "@/components/use-export-watch";
import { useSavedPdf } from "@/components/use-saved-pdf";
import type { LeftOutRow, ProgramOnPage } from "@/lib/client-page-data";
import { perDay, totals } from "@/lib/client-training";
import { monthText, type DailyCheck } from "@/lib/daily";
import { daysCount, exercisesCount, formatMonth, LANGS, monthShort, t, workoutsCount, type Lang } from "@/lib/i18n";
import { nextMonthISO } from "@/lib/month";
import { programName, untilText } from "@/lib/month-programs";
import type { PainLevel } from "@/lib/pain";
import { exportAction } from "@/lib/pdf-export-protocol";
import { titleIsMonth } from "@/lib/program-detail";
import type { TrainingRecords } from "@/lib/records-data";
import type { ShareState } from "@/lib/share-state";
import { copyMonth, newProgramHref } from "@/lib/shelf";
import { addDays, dayAndMonth, daysBetween, durationText, monthName } from "@/lib/week";
import { dailyDay, workoutDays } from "@/lib/workout-days";
import styles from "./client-page.module.css";

const TAP = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
/** So many months stand in the bar; on a phone one fewer once there are more. The others wait behind "Earlier". */
const TABS = 5;
/** "22 Dec" */
const dayShort = (lang: Lang, day: string) => `${Number(day.slice(8))} ${monthShort(lang, day)}`;
/** Further away than this a month says its year. */
const NEAR_DAYS = 200;

export interface MonthProgramOnPage extends ProgramOnPage {
  /** The day a newer program of the same month took over; null = it is still that month's. */
  until: string | null;
  share: ShareState;
}
export interface MonthReport {
  id: string;
  name: string;
  picture: string | null;
  level: PainLevel;
  /** The client's own day, and how it is said. */
  day: string;
  when: string;
}
export interface ClientMonthProps {
  client: { id: string; name: string | null; firstName: string; initials: string; lang: Lang };
  /** Oldest first. */
  programs: MonthProgramOnPage[];
  /** The program the client trains with now. */
  home: string | null;
  /** The client's own day. */
  today: string;
  /** What Alişan writes for now. */
  writing: { month: string; written: boolean };
  /** Null for a staff account: their own training is not recorded. */
  training: TrainingRecords | null;
  /** On which days the daily routine was done. */
  daily: readonly DailyCheck[];
  /** Of the program in use. */
  leftOut: LeftOutRow[];
  /** Every pain report, newest first. */
  reports: MonthReport[];
}

export default function ClientMonth({ lang, client, programs, home, today, writing, training, daily, leftOut, reports }: ClientMonthProps & { lang: Lang }) {
  const thisMonth = `${today.slice(0, 7)}-01`;
  const first = programs.find((p) => p.id === home) ?? programs.at(-1) ?? null;
  // An older program can still be the one in use: then the month that is looked at is this one, until he taps it.
  const [chosen, setChosen] = useState({ id: first?.id ?? null, month: first && first.monthStart > thisMonth ? first.monthStart : thisMonth });
  const program = programs.find((p) => p.id === chosen.id) ?? first;
  const { month } = chosen;
  const choose = (p: MonthProgramOnPage) => setChosen({ id: p.id, month: p.monthStart });
  const mine = reports.filter((r) => r.day.slice(0, 7) === month.slice(0, 7));

  return (
    <>
      <div className={styles.months}>
        {programs.length > 0 && <MonthBar lang={lang} programs={programs} chosen={program} onChoose={choose} />}
        <Link href={newProgramHref(client.id, writing.written ? null : writing.month)} className={styles.write} data-twa-main={writing.written ? undefined : true} data-twa-write>
          <LinkPulse className="flex items-center justify-center gap-2">
            {writing.written && <Plus aria-hidden className="size-[18px]" />}
            {writing.written ? t(lang, "admin.newProgram") : t(lang, "shelf.writeMonth", { month: monthName(lang, writing.month) })}
          </LinkPulse>
        </Link>
      </div>

      <div key={program?.id ?? "none"} className={styles.swap}>
        <Cover lang={lang} client={client} program={program} programs={programs} home={home} today={today} />
        {mine.length > 0 ? (
          <section aria-labelledby="twa-client-pain" className={styles.section} data-twa-client-pain>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-x-4">
              <h2 id="twa-client-pain" className={styles.heading}>
                {t(lang, "reports.title")}
              </h2>
              <AllPain lang={lang} clientId={client.id} />
            </div>
            <ul className="grid gap-1.5">
              {mine.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/pain-reports?client=${client.id}&report=${r.id}`} className={`block rounded-2xl bg-brand-tint ${TAP}`}>
                    <LinkPulse className="flex min-h-[62px] items-center gap-3.5 py-[9px] pl-[9px] pr-3">
                      <Picture videoId={r.picture} />
                      <span className="min-w-0 flex-1 leading-snug">
                        <span className="block font-semibold text-foreground [overflow-wrap:anywhere]">{r.name}</span>
                        <span className="block text-[15px] text-muted-foreground">
                          {t(lang, `pain.${r.level}`)}, {r.when}
                        </span>
                      </span>
                      <LevelBars level={r.level} />
                      <ChevronRight aria-hidden className="size-5 flex-none text-muted-foreground" />
                    </LinkPulse>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          reports.length > 0 && (
            <div className="mt-3">
              <AllPain lang={lang} clientId={client.id} />
            </div>
          )
        )}
        <Training lang={lang} program={program} month={month} today={today} training={training} daily={daily} />
        {program && program.id === home && leftOut.length > 0 && <LeftOut lang={lang} programId={program.id} rows={leftOut} firstName={client.firstName} />}
      </div>
    </>
  );
}

const AllPain = ({ lang, clientId }: { lang: Lang; clientId: string }) => (
  <Link href={`/admin/pain-reports?client=${clientId}`} className={`inline-flex min-h-11 items-center font-semibold text-brand ${TAP}`} data-twa-all-pain>
    <LinkPulse className="flex items-center gap-1">
      {t(lang, "client.allPain")}
      <ChevronRight aria-hidden className="size-4" />
    </LinkPulse>
  </Link>
);

// ---------------------------------------------------------------------------
// The months

function MonthBar({ lang, programs, chosen, onChoose }: { lang: Lang; programs: MonthProgramOnPage[]; chosen: MonthProgramOnPage | null; onChoose: (p: MonthProgramOnPage) => void }) {
  const from = Math.max(0, programs.length - TABS);
  const older = programs.slice(0, from);
  /** With "Earlier" in the bar a phone has room for one month fewer: that one is in the menu there. */
  const edge = from > 0 ? programs[from] : null;
  const among = chosen !== null && older.includes(chosen);
  const atEdge = chosen !== null && chosen === edge;
  const name = (p: MonthProgramOnPage) => `${monthShort(lang, p.monthStart)} ${p.monthStart.slice(0, 4)}`;
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current?.querySelector('button[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []);
  return (
    <div ref={strip} role="group" aria-label={t(lang, "client.programs")} className={styles.tabs} data-twa-months>
      {edge && (
        <DeskMenu
          name={t(lang, "client.earlier")}
          className={styles.tab}
          buttonProps={{ "aria-pressed": among, "data-twa-earlier": true, "data-twa-edge": atEdge || undefined }}
          label={
            <span className="flex items-center gap-1">
              {among ? name(chosen) : atEdge ? (
                <>
                  <span className="sm:hidden">{name(chosen)}</span>
                  <span className="max-sm:hidden">{t(lang, "client.earlier")}</span>
                </>
              ) : (
                t(lang, "client.earlier")
              )}
              <ChevronDown aria-hidden className="size-4" />
            </span>
          }
        >
          {[edge, ...older.toReversed()].map((p) => (
            <button key={p.id} type="button" onClick={() => onChoose(p)} className={`${MENU_ITEM} ${p === edge ? "sm:hidden" : ""}`}>
              <span className="flex-1">
                {formatMonth(p.monthStart, lang)}
                {p.until && `, ${untilText(lang, p.until)}`}
              </span>
              {p === chosen && <Check aria-hidden className="size-[18px] text-muted-foreground" />}
            </button>
          ))}
        </DeskMenu>
      )}
      {programs.slice(from).map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={p === chosen}
          aria-label={programName(lang, p.monthStart, p.until, "")}
          onClick={() => onChoose(p)}
          className={styles.tab}
          data-twa-tab={p.monthStart}
          data-twa-in-menu={p === edge || undefined}
        >
          <span>{monthShort(lang, p.monthStart)}</span>
          {p.until && <small data-twa-until>{untilText(lang, p.until)}</small>}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The cover

function Cover({
  lang,
  client,
  program,
  programs,
  home,
  today,
}: {
  lang: Lang;
  client: ClientMonthProps["client"];
  program: MonthProgramOnPage | null;
  programs: MonthProgramOnPage[];
  home: string | null;
  today: string;
}) {
  const pdf = useSavedPdf();
  const action = exportAction(useExportDevice(), "saved", "program");
  if (!program) {
    return (
      <section className={styles.cover}>
        <span aria-hidden className={styles.initials}>
          {client.initials}
        </span>
        <h2 className={styles.title}>{t(lang, "client.noPrograms")}</h2>
      </section>
    );
  }
  const name = monthName(lang, program.monthStart);
  const near = Math.abs(daysBetween(today, program.monthStart)) < NEAR_DAYS;
  const status = program.until
    ? untilText(lang, program.until)
    : program.id === home
      ? t(lang, "client.inUse", { name: client.firstName })
      : program.monthStart > today
        ? t(lang, "client.starts", { day: dayAndMonth(lang, program.monthStart) })
        : null;
  const copyTo = copyMonth(program.monthStart, programs.map((p) => p.monthStart), new Date(`${today}T12:00:00Z`));
  return (
    <section aria-labelledby="twa-cover-title" className={styles.cover} data-twa-cover={program.monthStart}>
      <span aria-hidden className={styles.picture}>
        <Still videoId={program.picture} size="large" />
      </span>
      {!titleIsMonth(program.title, program.monthStart) && <p className={styles.over}>{program.title}</p>}
      <h2 id="twa-cover-title" className={styles.title}>
        {near ? name : formatMonth(program.monthStart, lang)}
      </h2>
      <p className={styles.line}>{[daysCount(lang, workoutDays(program.days).length), status].filter(Boolean).join(" · ")}</p>
      <div className={styles.acts}>
        <Link href={`/admin/clients/${client.id}/programs/${program.id}/edit`} className={styles.on} data-twa-main data-twa-edit>
          <LinkPulse>{t(lang, "client.edit", { month: name })}</LinkPulse>
        </Link>
        <ShareButton
          className={styles.on}
          target={{ programId: program.id, kind: "client", title: program.title, monthStart: program.monthStart, clientName: client.name, defaultLang: client.lang }}
          initial={program.share}
        />
        <DeskMenu
          name={t(lang, "client.more")}
          className={styles.on}
          onOpen={pdf.probe}
          buttonProps={{ "aria-busy": pdf.waiting || undefined, "data-twa-more": true }}
          label={
            <>
              {t(lang, "client.more")}
              {pdf.waiting ? <Loader2 aria-hidden className="size-[18px] animate-spin" /> : <ChevronDown aria-hidden className="size-[18px]" />}
            </>
          }
        >
          {/* One tap: the PDF in the language he chooses. */}
          <div className="flex min-h-12 items-center gap-2 pl-3 pr-1 text-[15.5px] font-semibold text-foreground" data-twa-pdf>
            <FileDown aria-hidden className="size-[18px] flex-none text-muted-foreground" />
            <span className="flex-1 pr-1">{t(lang, "export.pdf")}</span>
            {LANGS.map((l) => (
              <button
                key={l}
                type="button"
                disabled={pdf.waiting}
                aria-label={`${t(lang, "export.pdf")}, ${t(lang, `lang.${l}`)}`}
                onClick={() => {
                  if (pdf.signedIn() && (action === "download" || action === "open-inline")) pdf.startSaved(action, { mode: "program", id: program.id }, l);
                }}
                className={`min-h-11 min-w-12 rounded-[10px] bg-pill text-[14px] font-bold uppercase transition disabled:opacity-50 ${TAP}`}
              >
                {l}
              </button>
            ))}
          </div>
          <Link href={newProgramHref(client.id, copyTo, { copyFrom: program.id })} className={MENU_ITEM} data-twa-copy-to>
            <Copy aria-hidden className="size-[18px] flex-none text-muted-foreground" />
            <LinkPulse className="flex-1">{t(lang, "client.copyTo", { month: monthName(lang, copyTo) })}</LinkPulse>
          </Link>
          <Link href={`/admin/clients/${client.id}/view/${program.id}`} className={MENU_ITEM} data-twa-view>
            <Eye aria-hidden className="size-[18px] flex-none text-muted-foreground" />
            <LinkPulse className="flex-1">{t(lang, "admin.viewAsUser")}</LinkPulse>
          </Link>
        </DeskMenu>
      </div>
      <p role="status" className="empty:hidden" data-twa-pdf-status>
        {pdf.stalled && (
          <a
            href={pdf.stalled.href}
            target={pdf.stalled.newTab ? "_blank" : undefined}
            rel={pdf.stalled.newTab ? "noopener" : undefined}
            onClick={() => window.setTimeout(pdf.dismiss, 0)}
            className={`${styles.on} mt-2`}
            data-twa-pdf-fallback
          >
            <ExternalLink aria-hidden className="size-[18px]" />
            {t(lang, "export.fallback")}
          </a>
        )}
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// What the client did

function Training({
  lang,
  program,
  month,
  today,
  training,
  daily,
}: {
  lang: Lang;
  program: MonthProgramOnPage | null;
  month: string;
  today: string;
  training: TrainingRecords | null;
  daily: readonly DailyCheck[];
}) {
  const name = monthName(lang, month);
  const lastDay = addDays(nextMonthISO(month), -1);
  const inMonth = (training?.workouts ?? []).filter((w) => w.day >= month && w.day <= lastDay);
  const opened = (training?.opens ?? []).filter((day) => day >= month && day <= lastDay);
  const trained = inMonth.map((w) => w.day);
  const sum = totals(inMonth, month, lastDay);
  const days = program ? workoutDays(program.days) : [];
  const routine = program && dailyDay(program.days);
  const times = program ? perDay(inMonth, program.id, days.map((d) => d.title)) : [];
  const current = month === `${today.slice(0, 7)}-01`;
  const often = ({ times: n, last }: { times: number; last: string | null }) =>
    t(lang, current ? (n === 0 ? "client.notYet" : n === 1 ? "client.once" : "client.times") : n === 0 ? "client.notIn" : n === 1 ? "client.onceIn" : "client.timesIn", { n, month: name }) +
    (last ? t(lang, "client.last", { day: dayShort(lang, last) }) : "");
  const recorded = trained.length > 0 || opened.length > 0;
  if (!training && days.length === 0) return null;
  return (
    <section aria-labelledby="twa-client-training" className={styles.section} data-twa-training>
      <h2 id="twa-client-training" className={`mb-1.5 ${styles.heading}`}>
        {training ? t(lang, "client.training", { month: name }) : t(lang, "client.days")}
      </h2>
      {training && (
        <p className="mb-1 text-foreground" data-twa-training-line>
          {!training.ready
            ? t(lang, "client.notRecording")
            : sum.workouts === 0
              ? t(lang, "client.noTraining", { month: name })
              : `${t(lang, "client.summary", { workouts: workoutsCount(lang, sum.workouts), exercises: exercisesCount(lang, sum.exercises), time: durationText(lang, sum.seconds) })} ${t(lang, "client.lastOne", { day: dayAndMonth(lang, trained.reduce((a, b) => (a > b ? a : b))) })}`}
        </p>
      )}
      <div className={styles.train}>
        {(days.length > 0 || routine) && (
          <ul className={styles.days} data-twa-two={!recorded || undefined} data-twa-client-days>
            {days.map((day, i) => (
              <Row key={i} picture={day.picture} title={day.title}>
                {trained.length > 0 ? often(times[i]) : exercisesCount(lang, day.exercises)}
              </Row>
            ))}
            {routine && (
              <Row picture={routine.picture} title={t(lang, "daily.title")}>
                {training?.ready ? monthText(lang, daily, month, today) : exercisesCount(lang, routine.exercises)}
              </Row>
            )}
          </ul>
        )}
        {recorded && training?.ready && (
          <div className={styles.calendar}>
            <MonthGrid lang={lang} month={month} trained={trained} opened={opened} today={today} />
            {opened.some((day) => !trained.includes(day)) && <p className="mt-2 text-[14px] leading-snug text-muted-foreground">{t(lang, "client.outlined")}</p>}
          </div>
        )}
      </div>
    </section>
  );
}

function Picture({ videoId, off }: { videoId: string | null; off?: boolean }) {
  return (
    <span aria-hidden className={`h-11 w-[58px] flex-none overflow-hidden rounded-[9px] ${off ? "opacity-40 grayscale" : ""}`}>
      <Still videoId={videoId} lazy />
    </span>
  );
}

function Row({ picture, title, off, children, action }: { picture: string | null; title: string; off?: boolean; children?: ReactNode; action?: ReactNode }) {
  return (
    <li className={styles.row}>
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
    <section aria-labelledby="twa-left-out" aria-busy={busy || undefined} className={styles.section} data-twa-left-out>
      <h2 id="twa-left-out" className={styles.heading}>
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
