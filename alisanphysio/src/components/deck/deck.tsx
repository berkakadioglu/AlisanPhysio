"use client";

/**
 * The workout deck: a day's exercises side by side, one on the screen. A layer
 * over the page, mounted while the days are shown, because the ONE YouTube
 * player lives in it: it is prepared there and never moves in the document
 * (moving an iframe reloads it).
 *
 * The body (bar, tiles, pages, set button) is made new for every day; the
 * player is its sibling and lies over the place the page leaves for it
 * (deck.module.css keeps both in the same variables). A video starts by itself,
 * without sound, when its page stands still, or with a tap, and plays until
 * anything else happens: a swipe, another exercise, a sheet, Finish, the days,
 * the page in the background.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay } from "@/lib/programme-view";
import { startsByItself, STANDS_MS, VISIBLE_PART, visiblePart } from "@/lib/video-start";
import { hasTicks, marksOf, nextPosition, openAbove, type ExerciseAsk, type WorkoutLogEntry, type WorkoutSession } from "@/lib/workout";
import { youtubeListThumb, youtubeThumb } from "@/lib/youtube";
import { PainSheet } from "@/components/pain/pain-parts";
import type { PainDesk } from "@/components/pain/use-pain";
import type { DayWorkouts } from "@/components/workout/use-day-workouts";
import { useWakeLock } from "@/components/workout/use-wake-lock";
import SaveLine, { type AccountNews } from "@/components/workout/save-line";
import Notice, { type NoticeText } from "@/components/notice";
import Sheet from "@/components/sheet";
import { beep } from "./beep";
import DeckDock from "./deck-dock";
import DeckPage, { AllSteps } from "./deck-page";
import DeckPlayer, { type VideoTap } from "./deck-player";
import { AllExercisesSheet, BeforeThis, FinishedScreen, FinishSheet, Stopwatch, Tiles, type AskedBefore, type Kept } from "./deck-parts";
import { useModalLayer } from "./use-modal-layer";
import { prefersStill, usePager } from "./use-pager";
import styles from "./deck.module.css";

const TIMER_MS = 200;
const TOAST_MS = 6000;
const NOTICE_MS = 3000;
const NO_REPORTS: never[] = [];

type OpenSheet = { kind: "all" | "finish" } | { kind: "steps"; key: string } | { kind: "pain"; position: number; words: boolean };

export default function Deck({
  lang,
  days,
  open,
  warmId,
  workouts,
  log,
  preview,
  account,
  keptWhere,
  askCoach,
  pain = null,
  resting = false,
  onClose,
}: {
  lang: Lang;
  days: ViewDay[];
  /** The open day's index; null shows the days. */
  open: number | null;
  /** The video the client would most likely start with. */
  warmId: string | null;
  workouts: DayWorkouts;
  /** Every finished workout that is known, of all programs: the week on the last screen. */
  log: readonly WorkoutLogEntry[];
  /** The staff preview: nothing is recorded. */
  preview: boolean;
  /** What the account has of the running workouts; null where nothing goes there. */
  account: AccountNews | null;
  /** Where a finished workout is right now, by its id. */
  keptWhere: (id: string) => Kept;
  /** The address of Alişan's chat with these words ready in it; null: no way to him from here (the staff preview). */
  askCoach: ((text: string) => string | null) | null;
  /** "Hurts?"; null on the private link page. */
  pain?: PainDesk | null;
  /** Something else on the page has the one video player for now (the daily routine). */
  resting?: boolean;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  /** The day in the layer: it stays while the layer fades out. */
  const [dayIndex, setDayIndex] = useState(open);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [finished, setFinished] = useState<{ entry: WorkoutLogEntry; session: WorkoutSession } | null>(null);

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open !== null) {
      setDayIndex(open);
      setFinished(null);
    }
  }

  const day = dayIndex === null ? undefined : days[dayIndex];
  const session = finished?.session ?? (dayIndex === null || !day ? null : workouts.sessionFor(dayIndex));
  const at = session?.at ?? 0;
  const exercise = day?.exercises[at];

  // The video that plays, or is on its way, while its exercise is on the screen.
  const place = open === null || finished ? null : `${open}:${at}`;
  const [tap, setTap] = useState<(VideoTap & { place: string }) | null>(null);
  if (tap && tap.place !== place) setTap(null);
  const taps = useRef(0);
  const videoId = exercise?.videoId ?? null;
  /** The exercise whose video is not started for the client again: they paused it, or it would not start. */
  const [held, setHeld] = useState<string | null>(null);
  if (held !== null && held !== place) setHeld(null);
  const [notice, setNotice] = useState("");
  const onPlay = useCallback(() => {
    if (!place || !videoId) return;
    if (!navigator.onLine) {
      setNotice(t(lang, "deck.noConnection"));
      return;
    }
    const n = ++taps.current;
    // A tap while it is on its way by itself: now somebody asked for it.
    setTap((now) => (now && !now.auto ? now : { id: videoId, n, place }));
  }, [place, videoId, lang]);
  const onQuiet = useCallback(() => setTap(null), []);
  const onGiveUp = useCallback(() => {
    setTap(null);
    setHeld(place);
    if (!navigator.onLine && tap && !tap.auto) setNotice(t(lang, "deck.noConnection"));
  }, [place, tap, lang]);
  const onPaused = useCallback((paused: boolean) => setHeld(paused ? place : null), [place]);

  // When it starts by itself (lib/video-start).
  const [stands, setStands] = useState(false);
  const phone = usePhone();
  const starts = startsByItself({
    ...phone,
    open: place !== null,
    still: stands,
    // DeckBody says "stands" only without a sheet.
    sheet: false,
    video: videoId !== null && !exercise?.off && !failed.has(videoId),
    playing: tap !== null,
    held: held !== null,
  });
  useEffect(() => {
    if (!starts || !place || !videoId) return;
    const id = window.setTimeout(() => {
      const picture = rootRef.current?.querySelector("[data-twa-page]:not([inert]) [data-twa-picture]")?.getBoundingClientRect();
      if (!picture || visiblePart(picture, { width: window.innerWidth, height: window.innerHeight }) <= VISIBLE_PART) return;
      setTap((now) => now ?? { id: videoId, n: ++taps.current, place, auto: true });
    }, STANDS_MS);
    return () => window.clearTimeout(id);
  }, [starts, place, videoId]);
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden") setTap(null);
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(""), NOTICE_MS);
    return () => window.clearTimeout(id);
  }, [notice]);

  /** A workout that was deleted a moment ago. */
  const [deleted, setDeleted] = useState<NoticeText | null>(null);
  const onDeletedGone = useCallback(() => setDeleted(null), []);
  function deleteWorkout() {
    const undo = dayIndex === null ? null : workouts.discard(dayIndex);
    if (undo) setDeleted({ n: Date.now(), text: t(lang, "deck.deleted"), undoLabel: t(lang, "deck.undo"), undo });
    onClose();
  }

  const running = open !== null && !finished && session?.since != null;
  const { requestWakeLock } = useWakeLock(running);
  useModalLayer(rootRef, open !== null);

  const onFailed = useCallback((id: string) => setFailed((ids) => (ids.has(id) ? ids : new Set(ids).add(id))), []);

  return (
    <>
      <div
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-label={day?.title}
        tabIndex={-1}
        inert={open === null}
        data-twa-open={open !== null || undefined}
        className={styles.deck}
        data-twa-deck
      >
        {day && dayIndex !== null && session && day.exercises.length > 0 && (
          <DeckBody
            key={dayIndex}
            lang={lang}
            day={day}
            dayIndex={dayIndex}
            open={open !== null}
            asks={workouts.asks[dayIndex]}
            session={session}
            workouts={workouts}
            log={log}
            preview={preview}
            account={account}
            pain={pain}
            failed={failed}
            tapped={tap !== null && !tap.auto}
            notice={notice}
            kept={finished?.entry.id ? keptWhere(finished.entry.id) : "phone"}
            askCoach={askCoach}
            onPlay={onPlay}
            onQuiet={onQuiet}
            onStands={setStands}
            onDelete={deleteWorkout}
            finished={finished?.entry ?? null}
            onFinished={(entry) => setFinished({ entry, session })}
            onGesture={requestWakeLock}
            onClose={onClose}
          />
        )}
        {!resting && (
          <DeckPlayer
            tap={tap}
            // A day that is open already (a reload) most likely starts where it stands.
            warmId={(open !== null && !exercise?.off && videoId) || warmId}
            vertical={exercise?.vertical ?? false}
            title={exercise?.name ?? ""}
            onFailed={onFailed}
            onGiveUp={onGiveUp}
            onPaused={onPaused}
          />
        )}
      </div>
      <Notice notice={deleted} ms={TOAST_MS} onGone={onDeletedGone} />
    </>
  );
}

/** What the phone says about itself, as far as a video that starts by itself needs it. */
function usePhone(): { hidden: boolean; online: boolean; calm: boolean; saving: boolean } {
  const [phone, setPhone] = useState({ hidden: true, online: true, calm: true, saving: true });
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const read = () =>
      setPhone({ hidden: document.visibilityState === "hidden", online: navigator.onLine, calm: prefersStill(), saving: Boolean(connection?.saveData) });
    const first = window.setTimeout(read, 0);
    document.addEventListener("visibilitychange", read);
    window.addEventListener("online", read);
    window.addEventListener("offline", read);
    motion.addEventListener("change", read);
    connection?.addEventListener?.("change", read);
    return () => {
      window.clearTimeout(first);
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener("online", read);
      window.removeEventListener("offline", read);
      motion.removeEventListener("change", read);
      connection?.removeEventListener?.("change", read);
    };
  }, []);
  return phone;
}

function DeckBody({
  lang,
  day,
  dayIndex,
  open,
  asks,
  session,
  workouts,
  log,
  preview,
  account,
  pain,
  failed,
  tapped,
  notice,
  kept,
  askCoach,
  onPlay,
  onQuiet,
  onStands,
  onDelete,
  finished,
  onFinished,
  onGesture,
  onClose,
}: {
  lang: Lang;
  day: ViewDay;
  dayIndex: number;
  open: boolean;
  asks: readonly ExerciseAsk[];
  session: WorkoutSession;
  workouts: DayWorkouts;
  log: readonly WorkoutLogEntry[];
  preview: boolean;
  account: AccountNews | null;
  pain: PainDesk | null;
  failed: ReadonlySet<string>;
  /** The exercise's video was tapped and may play. */
  tapped: boolean;
  /** Something about the video that has to be said. */
  notice: string;
  kept: Kept;
  askCoach: ((text: string) => string | null) | null;
  onPlay: () => void;
  /** No video any more, and the still is back. */
  onQuiet: () => void;
  /** The page of the current exercise stands still, and nothing lies over it. */
  onStands: (stands: boolean) => void;
  onDelete: () => void;
  finished: WorkoutLogEntry | null;
  onFinished: (entry: WorkoutLogEntry) => void;
  onGesture: () => void;
  onClose: () => void;
}) {
  const { act, clock, finish, welcomed } = workouts;
  const onWelcomed = useCallback(() => welcomed(dayIndex), [welcomed, dayIndex]);
  const [sheet, showSheet] = useState<OpenSheet | null>(null);
  const setSheet = useCallback(
    (next: OpenSheet | null) => {
      if (next) onQuiet();
      showSheet(next);
    },
    [onQuiet],
  );
  /** The line over the button; `undo` is the exercise that was just skipped. */
  const [toast, setToast] = useState<{ text: string; undo: number | null } | null>(null);
  const at = session.at;

  const since = session.startedAt;
  const hurts = useMemo(() => day.exercises.map((exercise) => pain?.find(exercise, since) ?? null), [pain, day, since]);
  const reported = useMemo(() => {
    const all = hurts.flatMap((h) => (h?.now ? [h.now] : []));
    return all.filter((r, i) => all.findIndex((o) => o.id === r.id) === i);
  }, [hurts]);
  const positionOf = useCallback((key: string) => day.exercises.findIndex((e) => e.key === key), [day]);
  const onHurts = useCallback((key: string) => setSheet({ kind: "pain", position: positionOf(key), words: false }), [positionOf, setSheet]);
  const onFine = useCallback(
    (key: string) => {
      const before = hurts[positionOf(key)]?.before;
      if (!pain || !before) return;
      pain.fine(before);
      setToast({ text: t(lang, "pain.fineToast"), undo: null });
    },
    [hurts, positionOf, pain, lang],
  );

  const go = useCallback((position: number) => void act(dayIndex, { type: "go", position }), [act, dayIndex]);
  const [moving, setMoving] = useState(false);
  const onMove = useCallback(() => {
    setMoving(true);
    onQuiet();
  }, [onQuiet]);
  const onStill = useCallback(() => setMoving(false), []);
  const pagerRef = usePager({ at, count: day.exercises.length, onStep: go, onMove, onStill });
  const stands = open && !moving && sheet === null && !finished;
  useEffect(() => {
    onStands(stands);
    return () => onStands(false);
  }, [stands, onStands]);

  // "Did you do the ones before this too?": once per workout, after a set, while required ones above are open.
  const [asking, setAsking] = useState<AskedBefore | null>(null);
  const latest = useRef({ session, asking });
  useEffect(() => {
    latest.current = { session, asking };
  });
  const askAfter = useCallback(
    (before: WorkoutSession, after: WorkoutSession) => {
      const { asking: now } = latest.current;
      const position = before.at;
      const more = (after.ticks[position] ?? 0) - (before.ticks[position] ?? 0);
      if (more > 0 && now?.kind === "ask") {
        // Another exercise was ticked: that is an answer too.
        if (now.position !== position) setAsking(null);
      } else if (more > 0 && !now && !after.asked && openAbove(after, asks, position).length > 0) {
        setAsking({ kind: "ask", position });
        act(dayIndex, { type: "asked", asked: true });
      } else if (more < 0 && now?.kind === "ask" && now.position === position) {
        // Its set was taken back before anybody answered: then it was not asked.
        setAsking(null);
        act(dayIndex, { type: "asked", asked: false });
      }
    },
    [act, dayIndex, asks],
  );
  useEffect(() => {
    if (asking?.kind !== "ticked") return;
    const id = window.setTimeout(() => setAsking(null), TOAST_MS);
    return () => window.clearTimeout(id);
  }, [asking]);
  function tickBefore(position: number) {
    const marks = marksOf(session, openAbove(session, asks, position));
    onGesture();
    act(dayIndex, { type: "setAbove", position });
    setAsking({ kind: "ticked", marks });
  }

  const onAskCoach = useMemo(() => {
    if (!askCoach) return undefined;
    return (name: string) => askCoach(t(lang, "deck.askCoachText", { day: day.title, name }));
  }, [askCoach, day.title, lang]);
  const onAllSteps = useCallback((key: string) => setSheet({ kind: "steps", key }), [setSheet]);

  const counting = open && session.timer != null && session.timer.since !== null;
  useEffect(() => {
    if (!counting) return;
    const id = window.setInterval(() => {
      const before = latest.current.session;
      const tones = clock(dayIndex);
      if (tones) beep(tones);
      askAfter(before, act(dayIndex, { type: "clock" }));
    }, TIMER_MS);
    return () => window.clearInterval(id);
  }, [counting, clock, act, askAfter, dayIndex]);

  // Back on the days: the count waits.
  useEffect(() => {
    if (!open) act(dayIndex, { type: "leave" });
  }, [open, act, dayIndex]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), toast.undo === null ? NOTICE_MS : TOAST_MS);
    return () => window.clearTimeout(id);
  }, [toast]);

  // The next pictures are on the phone before they are swiped in.
  const ahead = useMemo(
    () => [at - 1, at + 1, at + 2].map((i) => day.exercises[i]?.videoId).filter((id): id is string => Boolean(id)),
    [at, day],
  );
  useEffect(() => {
    if (!open) return;
    for (const id of ahead) new Image().src = youtubeThumb(id);
  }, [ahead, open]);

  // On the window: a button that was just used up (undo, done) takes the focus with it.
  const keys = open && !sheet && !finished;
  const last = day.exercises.length - 1;
  useEffect(() => {
    if (!keys) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowRight" && at < last) go(at + 1);
      else if (event.key === "ArrowLeft" && at > 0) go(at - 1);
      else if (event.key === "Escape") onClose();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [keys, at, last, go, onClose]);

  /** Only an optional one that nothing was done of. */
  const canSkip = asks[at].optional && !asks[at].off && !session.skipped[at] && (session.ticks[at] ?? 0) === 0 && session.timer?.position !== at;
  const skipAt = useCallback(
    (hurt: boolean) => {
      const after = act(dayIndex, { type: "skip", position: at, hurts: hurt });
      if (!hurt) setToast({ text: t(lang, "deck.skipped"), undo: at });
      const next = nextPosition(after, asks, at);
      if (next !== null) go(next);
    },
    [act, dayIndex, at, lang, asks, go],
  );
  const skip = useCallback(() => skipAt(false), [skipAt]);

  function undoSkip(position: number) {
    act(dayIndex, { type: "undo", position });
    go(position);
    setToast(null);
  }

  /** The report is safe: say so where the sheet was. */
  function closePain() {
    const open = sheet?.kind === "pain" ? sheet : null;
    const report = open && hurts[open.position]?.now;
    setSheet(null);
    if (pain && report && !finished) {
      setToast({ text: t(lang, pain.arrival(report.id) === "waiting" ? "pain.toastPhone" : "pain.toast"), undo: null });
    }
  }

  function askFinish() {
    // Nothing done: nothing to save, and nothing to ask.
    if (hasTicks(session)) setSheet({ kind: "finish" });
    else {
      finish(dayIndex, false);
      onClose();
    }
  }

  function save(markRest: boolean) {
    setSheet(null);
    const entry = finish(dayIndex, markRest);
    if (entry) onFinished(entry);
    else onClose();
  }

  const steps = sheet?.kind === "steps" ? day.exercises.find((e) => e.key === sheet.key) : undefined;

  return (
    <div className={styles.body}>
      <Backdrop videoId={day.exercises[at]?.videoId ?? null} />

      <div className={styles.content} inert={finished !== null}>
        <header className={styles.bar}>
          <button type="button" onClick={onClose} aria-label={t(lang, "deck.allDays")} className={styles.back} data-twa-back>
            <ChevronLeft aria-hidden strokeWidth={2.4} />
          </button>
          <div className={styles.titles}>
            <h1 className={styles.title}>{day.title}</h1>
            {!finished && (
              <SaveLine
                lang={lang}
                session={session}
                preview={preview}
                onPhone={workouts.onPhone(dayIndex)}
                account={account}
                welcome={open && workouts.pickedUp.has(dayIndex)}
                onWelcomed={onWelcomed}
              />
            )}
          </div>
          <Stopwatch
            lang={lang}
            session={session}
            onToggle={() => {
              if (session.since === null) onGesture();
              act(dayIndex, { type: "stopwatch" });
            }}
          />
          <button type="button" onClick={askFinish} className={styles.finish} data-twa-finish>
            {t(lang, "deck.finish")}
          </button>
        </header>

        <Tiles
          lang={lang}
          day={day}
          asks={asks}
          session={session}
          hurts={hurts.map((h) => Boolean(h?.now))}
          onGo={go}
          onAll={() => setSheet({ kind: "all" })}
        />

        <div className={styles.main}>
          <div ref={pagerRef} className={styles.pager} style={{ "--at": at } as CSSProperties} data-twa-pager>
            {day.exercises.map(
              (exercise, i) =>
                Math.abs(i - at) <= 1 && (
                  <DeckPage
                    key={exercise.key}
                    lang={lang}
                    exercise={exercise}
                    ask={asks[i]}
                    position={i}
                    current={i === at}
                    loading={i === at && tapped}
                    failed={exercise.videoId !== null && failed.has(exercise.videoId)}
                    onPlay={onPlay}
                    onAllSteps={onAllSteps}
                    onAskCoach={onAskCoach}
                    onSkip={i === at && canSkip ? skip : undefined}
                    skipped={session.skipped[i] ?? false}
                    pain={hurts[i]}
                    onHurts={pain?.asks ? onHurts : undefined}
                    onFine={pain?.asks ? onFine : undefined}
                  />
                ),
            )}
          </div>
          <BeforeThis
            lang={lang}
            asked={finished ? null : asking}
            open={asking?.kind === "ask" ? openAbove(session, asks, asking.position).length : 0}
            onYes={tickBefore}
            onNo={() => setAsking(null)}
            onUndo={(marks) => {
              act(dayIndex, { type: "putBack", marks });
              setAsking(null);
            }}
          />
          <DeckDock
            lang={lang}
            exercises={day.exercises}
            asks={asks}
            session={session}
            onAct={(input) => askAfter(session, act(dayIndex, input))}
            onGo={go}
            onFinish={askFinish}
            onGesture={onGesture}
          />
        </div>
      </div>

      <div role="status" className={styles.toastSpace}>
        {notice && !toast && !finished && (
          <p className={styles.toast} data-twa-toast>
            {notice}
          </p>
        )}
        {toast && !finished && (
          <p className={styles.toast} data-twa-toast>
            {toast.text}
            {toast.undo !== null && (
              <button type="button" onClick={() => undoSkip(toast.undo!)}>
                {t(lang, "deck.undo")}
              </button>
            )}
          </p>
        )}
      </div>

      {finished && (
        <FinishedScreen
          lang={lang}
          entry={finished}
          log={log}
          kept={preview ? "nowhere" : kept}
          pain={pain?.asks ? reported : NO_REPORTS}
          onWords={(report) =>
            setSheet({ kind: "pain", position: hurts.findIndex((h) => h?.now?.id === report.id), words: true })
          }
          onBack={onClose}
        />
      )}

      {sheet?.kind === "all" && (
        <AllExercisesSheet
          lang={lang}
          day={day}
          asks={asks}
          session={session}
          onGo={(position) => {
            setSheet(null);
            go(position);
          }}
          onAct={(input) => {
            if (input.type !== "setAll" || input.done) onGesture();
            return act(dayIndex, input);
          }}
          onFinish={askFinish}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "finish" && (
        <FinishSheet
          lang={lang}
          asks={asks}
          session={session}
          onFinish={save}
          onDelete={() => {
            setSheet(null);
            onDelete();
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "pain" && pain && day.exercises[sheet.position] && (
        <PainSheet
          lang={lang}
          report={hurts[sheet.position]?.now ?? null}
          words={sheet.words}
          arrival={pain.arrival(hurts[sheet.position]?.now?.id ?? "")}
          onLevel={(level) => {
            const report = hurts[sheet.position]?.now;
            if (report) pain.change(report, sheet.words ? { level } : { level, choice: null });
            else pain.report(day.exercises[sheet.position], { number: dayIndex + 1, title: day.title }, level);
          }}
          onChoice={(choice) => {
            const report = hurts[sheet.position]?.now;
            if (report) pain.change(report, { choice });
            closePain();
            if (choice === "skip") skipAt(true);
          }}
          onWords={(words) => {
            const report = hurts[sheet.position]?.now;
            if (report) pain.change(report, { words: words || null });
          }}
          onRemove={() => {
            const report = hurts[sheet.position]?.now;
            if (report) pain.remove(report);
            setSheet(null);
            if (!finished) setToast({ text: t(lang, "pain.removed"), undo: null });
          }}
          onClose={closePain}
        />
      )}
      {steps && (
        <Sheet title={steps.name} closeLabel={t(lang, "deck.close")} onClose={() => setSheet(null)} pull>
          <AllSteps lang={lang} exercise={steps} />
        </Sheet>
      )}
    </div>
  );
}

/** The exercise's picture, small, blurred and enlarged, behind everything: it fades to the next one. */
function Backdrop({ videoId }: { videoId: string | null }) {
  const [pair, setPair] = useState<{ now: string | null; old: string | null }>({ now: videoId, old: null });
  if (pair.now !== videoId) setPair({ now: videoId, old: pair.now });
  return (
    <div aria-hidden className={styles.backdrop}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {pair.old && <img key={`old-${pair.old}`} src={youtubeListThumb(pair.old)} alt="" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {pair.now && <img key={`now-${pair.now}`} src={youtubeListThumb(pair.now)} alt="" data-twa-now />}
    </div>
  );
}
