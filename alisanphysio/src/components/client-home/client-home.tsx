"use client";

/**
 * The client's home: a chat with Alişan that ends in the days of the program.
 * The same page shows an earlier or a coming month, and the staff preview
 * (`readOnly`) shows it without the client's own menu, records and messages.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, History } from "lucide-react";
import Deck from "@/components/deck/deck";
import DayCards from "@/components/programme-view/day-cards";
import { useProgramme } from "@/components/programme-view/use-programme";
import WeekDots from "@/components/week-dots";
import WhatsAppIcon from "@/components/whatsapp-icon";
import { readWorkoutLog } from "@/components/workout/workout-storage";
import { BRAND, coachWhatsAppUrl, pageTitle } from "@/lib/brand";
import { formatMonth, t, type Lang } from "@/lib/i18n";
import type { ProgramPage } from "@/lib/program-home-data";
import { localDay, monthName, trainingWeek, weekCountText } from "@/lib/week";
import AccountMenu from "./account-menu";
import { Bubble, DayChip, LineBubble, MessageBubble, NoteBubble } from "./bubbles";
import CoachAvatar from "./coach-avatar";
import EarlierSheet from "./earlier-sheet";
import LinkPulse from "./link-pulse";
import styles from "./client-home.module.css";

const NO_DAYS: never[] = [];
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
  credit,
}: {
  lang: Lang;
  /** The route root: "/dashboard", or the staff preview's. */
  base: string;
  page: ProgramPage;
  readOnly?: boolean;
  /** Alişan's picture, once there is one. */
  coachPhoto?: string;
  /** Who built the site, at the foot of the menu. */
  credit?: ReactNode;
}) {
  const { program, client } = page;
  const days = program?.days ?? NO_DAYS;
  const { open, openDay, closeDay, workouts, states, today, warmId } = useProgramme({
    title: pageTitle(t(lang, "dash.tab.programme")),
    days,
    workoutScope: readOnly ? null : (program?.id ?? null),
  });
  const [sheet, setSheet] = useState<"account" | "earlier" | null>(null);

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
  // days, or a new message, it opens there instead.
  useLayoutEffect(() => {
    const box = scroller.current;
    const target = unread.current ?? question.current;
    if (box && target && target.getBoundingClientRect().top < box.getBoundingClientRect().top) showFrom(target, "instant");
  }, [showFrom]);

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
  const doneToday = states ? workouts.log.find((e) => localDay(e.finishedAt) === today) : undefined;
  const asks =
    days.length === 0
      ? t(lang, "prog.noExercises")
      : running >= 0
        ? t(lang, "home.carryOn", { day: days[running].title })
        : doneToday && days[doneToday.dayNumber - 1]
          ? t(lang, "home.doneToday", { day: days[doneToday.dayNumber - 1].title })
          : page.asksForToday
            ? t(lang, "home.whichDay")
            : t(lang, "home.thisIs", { month: monthName(lang, page.monthStart) });

  const whatsApp = readOnly ? null : coachWhatsAppUrl("");
  const firstUnread = page.items.find((item) => item.kind === "message" && item.unread)?.key;

  return (
    <main id="main-content" className={styles.home} data-twa-home>
      <link rel="preconnect" href="https://www.youtube-nocookie.com" />
      <link rel="preconnect" href="https://i.ytimg.com" />

      <header className="flex-none bg-surface">
        <div className={`${styles.bar} flex h-[58px] items-center gap-[11px] pl-3.5 pr-2`}>
          <CoachAvatar photo={coachPhoto} />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[16.5px] font-bold text-foreground">{COACH_NAME}</p>
            <h1 className="truncate text-[13.5px] text-muted-foreground">{formatMonth(page.monthStart, lang)}</h1>
          </div>
          {whatsApp && (
            <a href={whatsApp} target="_blank" rel="noopener noreferrer" aria-label={t(lang, "home.whatsapp")} className={`${ROUND} text-brand`}>
              <WhatsAppIcon className="size-6" />
            </a>
          )}
          {readOnly ? (
            <span className={ROUND}>
              <Initials>{client.initials}</Initials>
            </span>
          ) : (
            <button
              type="button"
              aria-label={t(lang, "account.open")}
              aria-haspopup="dialog"
              onClick={() => setSheet("account")}
              className={ROUND}
              data-twa-me
            >
              <Initials>{client.initials}</Initials>
            </button>
          )}
        </div>
      </header>

      {!readOnly && program && (
        <WeekStrip
          lang={lang}
          href={`${base}/progress`}
          today={workouts.ready ? today : page.today}
          programId={program.id}
          programIds={page.programIds}
          ready={states !== null}
          log={workouts.log}
        />
      )}

      <div className={styles.view}>
        <div ref={scroller} className={styles.scroller}>
          <section aria-label={t(lang, "home.chat")} className={styles.thread}>
            {page.items.map((item) =>
              item.kind === "day" ? (
                <DayChip key={item.key}>{item.label}</DayChip>
              ) : item.kind === "note" ? (
                <NoteBubble key={item.key} lang={lang} item={item} scroller={scroller} />
              ) : item.kind === "message" ? (
                <div key={item.key} ref={item.key === firstUnread ? unread : undefined} className="w-full">
                  <MessageBubble item={item} />
                </div>
              ) : (
                <LineBubble key={item.key} item={item} />
              ),
            )}
            {program ? (
              <>
                <div ref={question} className="w-full">
                  <Bubble>
                    <p data-twa-question>{asks}</p>
                  </Bubble>
                </div>
                {days.length > 0 && (
                  <div className="flex w-full flex-1 flex-col px-[7px]">
                    <DayCards lang={lang} days={days} states={readOnly ? null : states} today={today} stacked onOpen={openDay} />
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

      {page.homeMonth ? (
        <div className={`${styles.bar} flex flex-none px-3 pb-2.5`}>
          <Link href={base} className={`${PILL} bg-play-badge text-play-badge-fg`} data-twa-back>
            <LinkPulse className="flex items-center gap-2">
              <ChevronLeft aria-hidden strokeWidth={2.4} className="size-5" />
              {t(lang, "home.backTo", { month: monthName(lang, page.homeMonth) })}
            </LinkPulse>
          </Link>
        </div>
      ) : (
        page.earlier.length > 0 && (
          <div className={`${styles.bar} flex flex-none px-3 pb-2.5`}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setSheet("earlier")}
              className={`${PILL} bg-[var(--bubble)] text-foreground`}
              data-twa-earlier-open
            >
              <History aria-hidden strokeWidth={2.2} className="size-5 text-brand" />
              {t(lang, "home.earlier")}
            </button>
          </div>
        )
      )}

      {sheet === "account" && <AccountMenu lang={lang} client={client} credit={credit} onClose={() => setSheet(null)} />}
      {sheet === "earlier" && (
        <EarlierSheet lang={lang} base={base} programs={page.earlier} year={page.monthStart.slice(0, 4)} onClose={() => setSheet(null)} />
      )}

      {days.length > 0 && (
        <Deck lang={lang} days={days} open={open} warmId={warmId} workouts={workouts} saved={!readOnly} onClose={closeDay} />
      )}
    </main>
  );
}

function Initials({ children }: { children: string }) {
  return (
    <span className="grid size-[38px] place-items-center rounded-full bg-pill font-display text-[15px] font-extrabold leading-none text-foreground">
      {children}
    </span>
  );
}

/** Monday to Sunday and how often the client trained: every program on this phone counts. */
function WeekStrip({
  lang,
  href,
  today,
  programId,
  programIds,
  ready,
  log,
}: {
  lang: Lang;
  href: string;
  today: string;
  programId: string;
  programIds: string[];
  /** The phone was read. */
  ready: boolean;
  /** The open program's workouts. */
  log: readonly { finishedAt: number }[];
}) {
  const others = useMemo(
    () => (ready ? programIds.filter((id) => id !== programId).flatMap((id) => readWorkoutLog(id)) : []),
    [ready, programId, programIds],
  );
  const week = trainingWeek(lang, ready ? [...others, ...log].map((e) => localDay(e.finishedAt)) : [], today);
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
