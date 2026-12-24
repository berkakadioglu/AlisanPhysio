"use client";

/**
 * The client's home: the week, the daily routine, and a chat with Alişan that
 * ends in the days of the program. The same page shows an earlier or a coming
 * month, and the staff preview (`readOnly`) shows it without the client's own
 * records and messages. The menu is the frame's (client-shell).
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, History } from "lucide-react";
import DailyRoutine from "@/components/daily/daily-routine";
import { useDaily } from "@/components/daily/use-daily";
import Deck from "@/components/deck/deck";
import { usePain, type PainDesk } from "@/components/pain/use-pain";
import DayCards from "@/components/programme-view/day-cards";
import { useProgramme } from "@/components/programme-view/use-programme";
import WeekDots from "@/components/week-dots";
import WhatsAppIcon from "@/components/whatsapp-icon";
import { accountCopies, dropCopy, record, recordWorkout, unsentCopies, useOutbox, whereIs, type OutboxState } from "@/components/workout/outbox";
import { useAccountSide } from "@/components/workout/use-account-side";
import { usePhoneLogs, type OtherCopies } from "@/components/workout/use-phone-logs";
import { BRAND, coachWhatsAppUrl, pageTitle } from "@/lib/brand";
import { formatMonth, t, type Lang } from "@/lib/i18n";
import { programName, untilText } from "@/lib/month-programs";
import type { PainReport } from "@/lib/pain";
import type { DailyCheck } from "@/lib/daily";
import type { ProgramPage } from "@/lib/program-home-data";
import type { ViewDay } from "@/lib/programme-view";
import { localDay, monthName, trainingWeek, weekCountText } from "@/lib/week";
import { mergeLogs, previewScope, type WorkoutLogEntry } from "@/lib/workout";
import { counts, dailyDay, workoutDays, type CountedDay, type DaysByProgram } from "@/lib/workout-days";
import { AboutBubble, Bubble, DayChip, LineBubble, MessageBubble, NoteBubble, PainBubble } from "./bubbles";
import CoachAvatar from "./coach-avatar";
import LinkPulse from "./link-pulse";
import ProgramsSheet from "./programs-sheet";
import styles from "./client-home.module.css";

const NOTHING: readonly string[] = [];
const NO_DAYS: ViewDay[] = [];
const NOT_ANY: readonly CountedDay[] = [];
/** The program is asked for again at most this often. */
const REFRESH_PAUSE_MS = 5000;
const COACH_NAME = BRAND.trainerName.split(" ")[0];
const ROUND = "grid size-[46px] flex-none place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-brand";
const PILL =
  "flex min-h-[46px] items-center gap-2 rounded-full pl-3.5 pr-[17px] text-[15px] font-semibold transition active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-reduce:transform-none";

export default function ClientHome({
  lang,
  base,
  page,
  readOnly = false,
  coachPhoto,
  onBusy,
}: {
  lang: Lang;
  /** The route root: "/dashboard", or the staff preview's. */
  base: string;
  page: ProgramPage;
  readOnly?: boolean;
  /** Alişan's picture, once there is one. */
  coachPhoto?: string;
  /** Something of this program is open that must not be taken away: a workout, or a sheet. */
  onBusy?: (busy: boolean) => void;
}) {
  const { program, client, records, running: onAccount } = page;
  const programId = program?.id ?? null;
  const days = useMemo(() => (program ? workoutDays(program.days) : NO_DAYS), [program]);
  const daily = useMemo(() => (program ? dailyDay(program.days) : null), [program]);
  /** What the counting needs to know of every program: what was recorded for a daily routine counts nowhere. */
  const daysOf = useMemo<DaysByProgram>(() => Object.fromEntries(page.programs.map((p) => [p.id, p.days])), [page.programs]);
  /** Whose records go to the server: a client's own. Nothing of staff is recorded. */
  const recorder = readOnly || client.staff ? null : client.id;
  // Without a place in the database only new items knock; they wait on the phone.
  const outbox = useOutbox(records.ready ? recorder : null);
  const known = useMemo(
    () => records.workouts.filter((w) => w.program === programId).map((w) => w.entry),
    [records.workouts, programId],
  );
  const onRecordOf = useCallback(
    (program: string, entry: WorkoutLogEntry) => {
      if (recorder) recordWorkout(recorder, program, entry);
    },
    [recorder],
  );
  const onRecord = useCallback((entry: WorkoutLogEntry) => programId && onRecordOf(programId, entry), [onRecordOf, programId]);
  // The unfinished workouts on the account: only for the client's own pages, and once the database has a place for them.
  const copies = recorder && records.ready && onAccount.ready ? onAccount.copies : null;
  const { saved, stuck, noPlace, news } = outbox;
  const account = useAccountSide({ client: recorder, program: programId, loaded: copies, news });
  const accountNews = useMemo(() => (account && !noPlace ? { saved, trouble: stuck } : null), [account, noPlace, saved, stuck]);
  const router = useRouter();
  const asked = useRef(0);
  const onBehind = useCallback(() => {
    if (Date.now() - asked.current < REFRESH_PAUSE_MS) return;
    asked.current = Date.now();
    router.refresh();
  }, [router]);
  const { open, openDay, closeDay, workouts, states, today, warmId } = useProgramme({
    title: pageTitle(t(lang, "dash.tab.programme")),
    days,
    allDays: (programId && daysOf[programId]) || NOT_ANY,
    // The staff preview remembers its workout too, in a place where it never meets the client's.
    workoutScope: readOnly ? programId && previewScope(programId) : programId,
    preview: readOnly,
    known,
    account,
    onRecord,
    asOf: page.loadedAt,
    onBehind,
  });
  const pain = usePain({
    client: recorder,
    program: programId,
    server: records.pain,
    outbox,
    today,
    asks: recorder !== null && records.ready,
  });

  // On which days the program was opened: the server keeps one line a day.
  const isOpen = open !== null;
  // The week counts every program: this one, the others on this phone, and the server's.
  const otherIds = useMemo(() => (readOnly ? NOTHING : page.programIds.filter((id) => id !== programId)), [readOnly, page.programIds, programId]);
  const otherCopies = useMemo<OtherCopies | null>(() => {
    if (!recorder || !copies) return null;
    return {
      copies: () => accountCopies(recorder, copies),
      unsent: () => unsentCopies(recorder),
      finished: new Set(records.workouts.map((w) => w.entry.id ?? "")),
      drop: ({ id, program, dayNumber, changedAt }) => dropCopy(recorder, program, { id, dayNumber, changedAt }),
    };
  }, [recorder, copies, records.workouts]);
  const others = usePhoneLogs(otherIds, onRecordOf, otherCopies);
  const everything = useMemo(() => {
    const isOne = ({ program, entry }: { program: string | null; entry: WorkoutLogEntry }) => counts({ program, dayNumber: entry.dayNumber, dayTitle: entry.dayTitle }, daysOf);
    const phone = [...workouts.log.map((entry) => ({ program: programId, entry })), ...others];
    return mergeLogs(phone.filter(isOne).map((o) => o.entry), records.workouts.filter(isOne).map((w) => w.entry));
  }, [workouts.log, others, records.workouts, daysOf, programId]);
  useEffect(() => {
    if (!isOpen || !recorder || !programId || !records.ready) return;
    const day = localDay(Date.now());
    record(recorder, { kind: "open", id: `${programId}:${day}`, program: programId, day });
  }, [isOpen, recorder, programId, records.ready]);

  const [programs, setPrograms] = useState(false);
  /** The daily routine is open: its sheet has the page's one video player then. */
  const [routine, setRoutine] = useState(false);

  const busy = isOpen || routine || programs;
  useEffect(() => onBusy?.(busy), [onBusy, busy]);

  const scroller = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLDivElement>(null);
  const unread = useRef<HTMLDivElement>(null);

  /** The scroller stops by itself at the newest line, so this never leaves a gap under the days. */
  const showFrom = useCallback((target: HTMLElement | null, behavior: ScrollBehavior) => {
    const box = scroller.current;
    if (!box || !target) return;
    box.scrollBy({ top: target.getBoundingClientRect().top - box.getBoundingClientRect().top - 8, behavior });
  }, []);

  // The chat opens at its newest line. When that hides the question over many
  // days, or a new message, it opens there instead; also when the message came
  // while the page was open (components/client-home/use-fresh).
  const firstUnread = page.items.find((item) => item.kind === "message" && item.unread)?.key;
  useLayoutEffect(() => {
    const box = scroller.current;
    const target = firstUnread ? unread.current : question.current;
    if (box && target && target.getBoundingClientRect().top < box.getBoundingClientRect().top) showFrom(target, "instant");
  }, [showFrom, firstUnread]);

  const [daysAway, setDaysAway] = useState(false);
  useEffect(() => {
    if (!question.current) return;
    const watch = new IntersectionObserver(
      ([entry]) => setDaysAway(!entry.isIntersecting && entry.boundingClientRect.top > (entry.rootBounds?.bottom ?? Infinity) - 1),
      { root: scroller.current },
    );
    watch.observe(question.current);
    return () => watch.disconnect();
  }, []);

  const running = states?.findIndex((s) => s.running) ?? -1;
  const doneToday = states?.findIndex((s) => s.last?.day === today) ?? -1;
  const asks =
    days.length === 0
      ? t(lang, daily ? "home.onlyDaily" : "prog.noExercises")
      : running >= 0
        ? t(lang, "home.carryOn", { day: days[running].title })
        : doneToday >= 0
          ? t(lang, "home.doneToday", { day: days[doneToday].title })
          : page.asksForToday
            ? t(lang, "home.whichDay")
            : program?.until
              ? t(lang, "home.thisWas", { month: monthName(lang, page.monthStart), until: untilText(lang, program.until) })
              : t(lang, "home.thisIs", { month: monthName(lang, page.monthStart) });

  const whatsApp = readOnly ? null : coachWhatsAppUrl("");
  // Reports made since the page was loaded stand after everything that was said before.
  const { fresh, lastSaid } = useMemo(() => {
    const drawn = new Set(page.items.map((item) => item.key));
    return {
      fresh: pain.reports.filter((r) => r.program === programId && !drawn.has(`pain-${r.id}`)).reverse(),
      lastSaid: page.items.findLast((item) => item.kind !== "line")?.key ?? null,
    };
  }, [page.items, pain.reports, programId]);

  return (
    <main id="main-content" className={styles.home} data-twa-home>
      <link rel="preconnect" href="https://www.youtube-nocookie.com" />
      <link rel="preconnect" href="https://i.ytimg.com" />

      <header className="flex-none bg-surface">
        <div className={`${styles.bar} flex h-[58px] items-center gap-[11px] pl-3.5 pr-2`}>
          <CoachAvatar photo={coachPhoto} />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[16.5px] font-bold text-foreground">{COACH_NAME}</p>
            <h1 className="truncate text-[13.5px] text-muted-foreground">{program?.until ? programName(lang, page.monthStart, program.until) : formatMonth(page.monthStart, lang)}</h1>
          </div>
          {whatsApp && (
            <a href={whatsApp} target="_blank" rel="noopener noreferrer" aria-label={t(lang, "home.whatsapp")} className={`${ROUND} text-brand`}>
              <WhatsAppIcon className="size-6" />
            </a>
          )}
        </div>
      </header>

      {program && (!readOnly || records.ready) && (
        <WeekStrip
          lang={lang}
          href={`${base}/progress`}
          today={workouts.ready ? today : page.today}
          ready={states !== null}
          log={everything}
        />
      )}

      {daily && programId && page.isHome && (
        <HomeDaily
          lang={lang}
          day={daily}
          dayNumber={days.length + 1}
          program={programId}
          scope={readOnly ? previewScope(programId) : client.staff ? programId : client.id}
          server={records.daily}
          client={recorder}
          outbox={outbox}
          today={workouts.ready && states !== null ? today : page.today}
          pain={pain}
          askCoach={readOnly ? null : coachWhatsAppUrl}
          onSheet={setRoutine}
        />
      )}

      <div className={styles.view}>
        <div ref={scroller} className={styles.scroller}>
          <section aria-label={t(lang, "home.chat")} className={styles.thread}>
            {page.items.map((item) => (
              <Fragment key={item.key}>
                {item.kind === "day" ? (
                  <DayChip>{item.label}</DayChip>
                ) : item.kind === "note" ? (
                  <NoteBubble lang={lang} item={item} scroller={scroller} />
                ) : item.kind === "message" ? (
                  <div ref={item.key === firstUnread ? unread : undefined} className="w-full">
                    <MessageBubble item={item} />
                  </div>
                ) : item.kind === "pain" ? (
                  <LivePain lang={lang} id={item.report.id} reports={pain.reports} time={item.time} />
                ) : item.kind === "about" ? (
                  <AboutBubble item={item} />
                ) : (
                  <LineBubble item={item} />
                )}
                {item.key === lastSaid && <FreshPain lang={lang} reports={fresh} />}
              </Fragment>
            ))}
            {program ? (
              <>
                <div ref={question} className="w-full">
                  <Bubble>
                    <p data-twa-question>{asks}</p>
                  </Bubble>
                </div>
                {days.length > 0 && (
                  <div className="flex w-full flex-1 flex-col px-[7px]">
                    <DayCards lang={lang} days={days} states={readOnly && !records.ready ? null : states} today={today} stacked onOpen={openDay} />
                  </div>
                )}
                {/* Another month: its routine can still be looked at, but not ticked. */}
                {daily && !page.isHome && (
                  <div className="w-full px-[7px]">
                    <DailyRoutine lang={lang} day={daily} dayNumber={days.length + 1} desk={null} askCoach={readOnly ? null : coachWhatsAppUrl} className="rounded-[18px] bg-[var(--bubble)] px-3" onSheet={setRoutine} />
                  </div>
                )}
              </>
            ) : client.staff ? (
              <LineBubble
                item={{
                  kind: "line",
                  key: "empty",
                  text: t(lang, "home.emptyStaff"),
                  action: { label: t(lang, "home.writeOwn"), href: `/admin/clients/${client.id}/programs/new` },
                }}
              />
            ) : (
              <Bubble>
                <p data-twa-question>
                  {client.firstName ? t(lang, "home.emptyName", { name: client.firstName }) : t(lang, "home.empty")}
                </p>
              </Bubble>
            )}
          </section>
        </div>
        {daysAway && days.length > 0 && (
          <button
            type="button"
            onClick={() =>
              showFrom(question.current, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth")
            }
            className="absolute bottom-3.5 left-1/2 min-h-[46px] -translate-x-1/2 rounded-full bg-brand-solid px-[18px] text-[15px] font-bold text-brand-solid-fg shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            {t(lang, "home.chooseDay")}
          </button>
        )}
      </div>

      {(page.homeMonth || page.programs.length > 1) && (
        <div className={`${styles.bar} flex flex-none flex-wrap gap-2 px-3 pb-2.5`}>
          {page.homeMonth && (
            <Link href={base} className={`${PILL} bg-play-badge text-play-badge-fg`} data-twa-back>
              <LinkPulse className="flex items-center gap-2">
                <ChevronLeft aria-hidden strokeWidth={2.4} className="size-5" />
                {t(lang, "home.backTo", { month: monthName(lang, page.homeMonth) })}
              </LinkPulse>
            </Link>
          )}
          {page.programs.length > 1 && (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setPrograms(true)}
              className={`${PILL} bg-[var(--bubble)] text-foreground`}
              data-twa-programs-open
            >
              <History aria-hidden strokeWidth={2.2} className="size-5 text-brand" />
              {t(lang, "programs.pill")}
            </button>
          )}
        </div>
      )}

      {programs && (
        <ProgramsSheet lang={lang} base={base} programs={page.programs} open={programId} client={recorder} onClose={() => setPrograms(false)} />
      )}

      {days.length > 0 && (
        <Deck
          lang={lang}
          days={days}
          open={open}
          warmId={warmId}
          workouts={workouts}
          log={everything}
          preview={readOnly}
          account={accountNews}
          keptWhere={(id) => (recorder && records.ready ? whereIs(outbox, id) : "phone")}
          askCoach={readOnly ? null : coachWhatsAppUrl}
          pain={pain}
          resting={routine}
          onClose={closeDay}
        />
      )}
    </main>
  );
}

/** A report as it is now; one the client removed is gone at once. */
function LivePain({ lang, id, reports, time }: { lang: Lang; id: string; reports: readonly PainReport[]; time: string }) {
  const report = reports.find((r) => r.id === id);
  return report ? <PainBubble lang={lang} report={report} time={time} /> : null;
}

function FreshPain({ lang, reports }: { lang: Lang; reports: readonly PainReport[] }) {
  return reports.map((report) => (
    <PainBubble key={report.id} lang={lang} report={report} time={new Date(report.at).toTimeString().slice(0, 5)} />
  ));
}

/** The strip of the daily routine under the week. What hurts and was left out today is not missing. */
function HomeDaily({
  lang,
  day,
  dayNumber,
  program,
  scope,
  server,
  client,
  outbox,
  today,
  pain,
  askCoach,
  onSheet,
}: {
  lang: Lang;
  day: ViewDay;
  dayNumber: number;
  program: string;
  scope: string;
  server: readonly DailyCheck[];
  client: string | null;
  outbox: OutboxState;
  today: string;
  pain: PainDesk;
  askCoach: ((text: string) => string | null) | null;
  onSheet: (open: boolean) => void;
}) {
  const leftOut = useMemo(() => day.exercises.map((exercise) => pain.find(exercise, null).now?.choice === "skip"), [day, pain]);
  const desk = useDaily({ day, program, scope, server, client, outbox, today, leftOut });
  return (
    <div className={`${styles.daily} ${desk.state.all ? "" : "bg-brand-tint"}`}>
      <DailyRoutine lang={lang} day={day} dayNumber={dayNumber} desk={desk} pain={pain} askCoach={askCoach} className={`${styles.bar} px-3.5`} onSheet={onSheet} />
    </div>
  );
}

/** Monday to Sunday and how often the client trained: every program counts, on this phone and on the server. */
function WeekStrip({
  lang,
  href,
  today,
  ready,
  log,
}: {
  lang: Lang;
  href: string;
  today: string;
  /** The phone was read. */
  ready: boolean;
  log: readonly WorkoutLogEntry[];
}) {
  const week = trainingWeek(lang, ready ? log.map((e) => localDay(e.finishedAt)) : [], today);
  const count = ready ? weekCountText(lang, week.workouts) : "";
  const trained = week.dots.filter((d) => d.trained).map((d) => d.name);
  return (
    <Link
      href={href}
      aria-label={[count, trained.join(", "), t(lang, "home.openProgress")].filter(Boolean).join(". ")}
      className="block flex-none bg-surface/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      data-twa-week-strip
    >
      <LinkPulse className={`${styles.bar} flex h-[50px] items-center gap-2.5 px-3.5 text-[14.5px] font-semibold leading-tight text-foreground`}>
        <WeekDots dots={week.dots} label={trained.join(", ")} />
        <span className="line-clamp-2 flex-1 text-balance text-right">{count}</span>
        <ChevronRight aria-hidden strokeWidth={2.6} className="size-[18px] flex-none text-muted-foreground" />
      </LinkPulse>
    </Link>
  );
}
