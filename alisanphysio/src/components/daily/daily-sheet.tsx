"use client";

/**
 * The routine's exercises, one under the other, each with a circle of its own.
 * A tap on one opens it: its video starts, without sound, with the text and
 * "Hurts?" as in a workout. There is one player for all of them; it stays where
 * it is in the page and lies over the place the open row leaves for it.
 * One that Alişan wrote as a text is shown as he wrote it, with one button.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Check, Play } from "lucide-react";
import { AllSteps } from "@/components/deck/deck-page";
import DeckPlayer, { type VideoTap } from "@/components/deck/deck-player";
import deck from "@/components/deck/deck.module.css";
import Still from "@/components/deck/still";
import { ExerciseNote, HurtsPill, PainSheet } from "@/components/pain/pain-parts";
import type { PainDesk } from "@/components/pain/use-pain";
import CoachingView from "@/components/programme-view/coaching-view";
import { RichBlocks } from "@/components/rich-text";
import Sheet, { SHEET_BUTTON_MAIN } from "@/components/sheet";
import WhatsAppIcon from "@/components/whatsapp-icon";
import { doseLine } from "@/components/workout/workout-text";
import { coachingContent } from "@/lib/coaching-blocks";
import { weekText } from "@/lib/daily";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay, ViewExercise } from "@/lib/programme-view";
import { exerciseAsk, pageCoaching } from "@/lib/workout";
import { youtubeWatchUrl } from "@/lib/youtube";
import type { DailyDesk } from "./use-daily";
import styles from "./daily.module.css";

const NOTICE_MS = 3000;

export default function DailySheet({
  lang,
  day,
  dayNumber,
  desk,
  pain,
  askCoach,
  written,
  onDone,
  onClose,
}: {
  lang: Lang;
  day: ViewDay;
  dayNumber: number;
  /** Null: an older month, only to look at. */
  desk: DailyDesk | null;
  pain: PainDesk | null;
  askCoach: ((text: string) => string | null) | null;
  written: boolean;
  /** The last one was ticked, and the sheet closes itself. */
  onDone: () => void;
  onClose: () => void;
}) {
  const [row, setRow] = useState<number | null>(null);
  const [tap, setTap] = useState<VideoTap | null>(null);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [hurts, setHurts] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const taps = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const place = useRef<HTMLDivElement>(null);

  const exercise = row === null ? null : day.exercises[row];

  const start = useCallback((id: string | null) => setTap(id && navigator.onLine ? { id, n: ++taps.current } : null), []);
  const noVideo = () => {
    if (!navigator.onLine) say(t(lang, "deck.noConnection"));
  };
  function openRow(at: number) {
    const next = row === at ? null : at;
    setRow(next);
    const shown = next === null ? null : day.exercises[next];
    start(shown && !shown.off ? shown.videoId : null);
  }

  // Looking away stops it, as in a workout.
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden") start(null);
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
  }, [start]);

  // Where the open row's picture stands: the player goes there without being moved in the page.
  useLayoutEffect(() => {
    const box = list.current;
    const target = place.current;
    if (!box) return;
    const put = () => {
      const outer = box.getBoundingClientRect();
      const inner = target?.getBoundingClientRect();
      const set = (name: string, value: number) => box.style.setProperty(name, `${Math.round(value)}px`);
      set("--head", inner ? inner.top - outer.top : 0);
      for (const kind of ["video", "tall"]) {
        set(`--${kind}-x`, inner ? inner.left - outer.left : 0);
        set(`--${kind}-w`, inner?.width ?? 200);
        set(`--${kind}-h`, inner?.height ?? 200);
      }
    };
    put();
    const watch = new ResizeObserver(put);
    watch.observe(box);
    if (target) watch.observe(target);
    return () => watch.disconnect();
  }, [row]);

  function say(text: string) {
    setNotice(text);
    window.setTimeout(() => setNotice((now) => (now === text ? "" : now)), NOTICE_MS);
  }

  const { state, off } = desk ?? { state: null, off: day.exercises.map((e) => Boolean(e.off)) };
  const finishIf = (all: boolean) => {
    if (!all) return;
    onDone();
    onClose();
  };
  const report = (at: number) => pain?.find(day.exercises[at], null) ?? null;
  const week = desk ? weekText(lang, desk.week) : null;

  function openHurts(at: number) {
    start(null);
    setHurts(at);
  }

  function closePain() {
    const now = hurts === null ? null : report(hurts)?.now;
    setHurts(null);
    if (pain && now) say(t(lang, pain.arrival(now.id) === "waiting" ? "pain.toastPhone" : "pain.toast"));
  }

  return (
    <>
      <Sheet
        title={t(lang, "daily.title")}
        below={
          <p className="mt-0.5 text-[14.5px] leading-snug text-muted-foreground">{[week && `${week}.`, t(lang, "daily.notWorkout")].filter(Boolean).join(" ")}</p>
        }
        closeLabel={t(lang, "deck.close")}
        onClose={onClose}
        foot={
          <>
            <p role="status" className="text-center text-[14.5px] font-semibold text-foreground [&:not(:empty)]:mb-2">
              {notice}
            </p>
            {desk && state && (
              <button
                type="button"
                onClick={() => {
                  if (state.all) onClose();
                  else finishIf(desk.toggleAll());
                }}
                className={SHEET_BUTTON_MAIN}
                data-twa-daily-foot
              >
                {state.all && <Check aria-hidden strokeWidth={3} className="mr-2 size-5" />}
                {t(lang, state.all ? "daily.done" : written ? "daily.one" : "daily.all")}
              </button>
            )}
          </>
        }
      >
        {written ? (
          <div className="pb-5" data-twa-daily-text>
            <CoachingView content={coachingContent(day.exercises[0].instructions)} lang={lang} />
          </div>
        ) : (
          <div ref={list} className={styles.rows} style={{ "--video-r": "14px", "--tall-r": "14px" } as CSSProperties} data-twa-daily-rows>
            <ul>
              {day.exercises.map((e, i) => {
                const open = row === i;
                const ticked = state?.ticked[i] ?? false;
                return (
                  <li key={e.key} className={styles.row} data-twa-off={off[i] || undefined}>
                    <div className={styles.line}>
                      <button type="button" aria-expanded={open} onClick={() => openRow(i)} className={styles.exercise} data-twa-daily-row={i}>
                        <span aria-hidden className={styles.thumb}>
                          <Still videoId={e.videoId} vertical={e.vertical} lazy />
                        </span>
                        <span className={styles.words}>
                          <b>{e.name}</b>
                          <span>{e.off ? t(lang, "daily.off") : doseLine(lang, exerciseAsk(e), false)}</span>
                        </span>
                      </button>
                      {desk && !e.off && (
                        <button
                          type="button"
                          aria-pressed={ticked}
                          aria-label={t(lang, "daily.oneAria", { name: e.name })}
                          onClick={() => finishIf(desk.toggle(i))}
                          className={styles.tick}
                          data-twa-daily-tick={i}
                        >
                          <span className={styles.ring}>
                            <Check aria-hidden strokeWidth={3.2} />
                          </span>
                        </button>
                      )}
                    </div>
                    {open && (
                      <div className={styles.detail}>
                        {e.videoId && !e.off && (
                          <div ref={place} className={styles.place} {...(e.vertical ? { "data-twa-tall": true } : { "data-twa-wide": true })}>
                            <Still videoId={e.videoId} vertical={e.vertical} size="large" />
                            {failed.has(e.videoId) ? (
                              <a href={youtubeWatchUrl(e.videoId)} target="_blank" rel="noopener noreferrer" className={deck.outside}>
                                {t(lang, "deck.openYouTube")}
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  start(e.videoId);
                                  noVideo();
                                }}
                                aria-label={t(lang, tap ? "deck.videoLoading" : "deck.playVideo")}
                                aria-busy={tap !== null || undefined}
                                className={deck.play}
                                data-twa-loading={tap !== null || undefined}
                                data-twa-play
                              >
                                <i aria-hidden>
                                  <Play strokeWidth={0} fill="currentColor" />
                                </i>
                              </button>
                            )}
                          </div>
                        )}
                        <Detail
                          lang={lang}
                          exercise={e}
                          pain={pain}
                          chat={askCoach?.(t(lang, "deck.askCoachText", { day: day.title, name: e.name })) ?? null}
                          at={i}
                          report={report(i)}
                          onHurts={openHurts}
                          onFined={() => say(t(lang, "pain.fineToast"))}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <DeckPlayer
              tap={tap}
              warmId={day.exercises.find((e) => e.videoId && !e.off)?.videoId ?? null}
              vertical={exercise?.vertical ?? false}
              title={exercise?.name ?? ""}
              onFailed={(id) => setFailed((ids) => new Set(ids).add(id))}
              onGiveUp={() => {
                start(null);
                noVideo();
              }}
            />
          </div>
        )}
      </Sheet>
      {hurts !== null && pain && (
        <PainSheet
          lang={lang}
          report={report(hurts)?.now ?? null}
          words={false}
          arrival={pain.arrival(report(hurts)?.now?.id ?? "")}
          onLevel={(level) => {
            const now = report(hurts)?.now;
            if (now) pain.change(now, { level, choice: null });
            else pain.report(day.exercises[hurts], { number: dayNumber, title: day.title }, level);
          }}
          onChoice={(choice) => {
            const now = report(hurts)?.now;
            if (now) pain.change(now, { choice });
            closePain();
          }}
          onWords={() => {}}
          onRemove={() => {
            const now = report(hurts)?.now;
            if (now) pain.remove(now);
            setHurts(null);
            say(t(lang, "pain.removed"));
          }}
          onClose={closePain}
        />
      )}
    </>
  );
}

/** What stands under the video: "Hurts?" and the notes about it, the purpose and every step. */
function Detail({
  lang,
  exercise,
  pain,
  chat,
  at,
  report,
  onHurts,
  onFined,
}: {
  lang: Lang;
  exercise: ViewExercise;
  pain: PainDesk | null;
  /** The address of Alişan's chat about it. */
  chat: string | null;
  at: number;
  report: ReturnType<PainDesk["find"]> | null;
  onHurts: (at: number) => void;
  onFined: () => void;
}) {
  const { goal, tempo } = pageCoaching(exercise.instructions);
  const asks = pain?.asks ?? false;
  const before = report?.before ?? null;
  return (
    <>
      {asks && !exercise.off && !before && (
        <div className={styles.hurts}>
          <HurtsPill lang={lang} reported={Boolean(report?.now)} onOpen={() => onHurts(at)} />
        </div>
      )}
      <ExerciseNote
        lang={lang}
        exercise={exercise}
        now={report?.now ?? null}
        before={before}
        onFine={
          asks && before
            ? () => {
                pain!.fine(before);
                onFined();
              }
            : undefined
        }
        onStill={asks ? () => onHurts(at) : undefined}
      />
      <div className="space-y-4">
        {goal.length > 0 && <RichBlocks blocks={goal} size="base" className="text-foreground" />}
        {tempo && (
          <p className="text-[15.5px] text-foreground">
            <b>{t(lang, "deck.tempo")}</b> {tempo}
          </p>
        )}
        <AllSteps lang={lang} exercise={exercise} />
        {exercise.externalUrl && (
          <a href={exercise.externalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">
            {t(lang, "prog.watchDemo")} <span aria-hidden>↗</span>
          </a>
        )}
        {chat && (
          <a href={chat} target="_blank" rel="noopener noreferrer" className={styles.ask} data-twa-ask-coach>
            <WhatsAppIcon className="size-[18px]" />
            {t(lang, "deck.askCoach")}
          </a>
        )}
      </div>
    </>
  );
}
