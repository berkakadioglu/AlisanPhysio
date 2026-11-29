"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { t, type Lang } from "@/lib/i18n";
import { coachingContent } from "@/lib/coaching-blocks";
import { dayParamFor } from "@/lib/share-link";
import type { ViewDay, ViewExercise } from "@/lib/programme-view";
import { isRichTextEmpty, richTextToPlain } from "@/lib/rich-text";
import {
  elapsedMinutes,
  isComplete,
  progressFraction,
  timedUnit,
  timerState,
  upNextFraction,
  upNextView,
  type ExerciseAsk,
} from "@/lib/workout";
import RichText from "@/components/rich-text";
import { useProgrammeWorkout, type ProgrammeWorkout, type WorkoutRun } from "@/components/workout/use-programme-workout";
import WorkoutStrip from "@/components/workout/workout-strip";
import { BusyLine, DoneCard, LastDoneLine, TrainingNow } from "@/components/workout/day-status";
import ExerciseThumb from "@/components/workout/thumb";
import TickButtons from "@/components/workout/tick-buttons";
import RingTimer from "@/components/workout/ring-timer";
import UpNextCard from "@/components/workout/up-next-card";
import { RowHeadText, RowShell, RowVideo, SkippedRow, WorkoutRowBody, type RowGutter } from "@/components/workout/workout-row";
import { doseLine, lastDoneText } from "@/components/workout/workout-text";
import CoachingView from "./coaching-view";

/** Phones: only one exercise open at a time (browse mode). */
const PHONE_QUERY = "(max-width: 767px)";
/** Notes longer than this start folded to a few lines, with "Read more". */
const NOTES_FOLD_CHARS = 320;

/**
 * The side gutters. Phones (< 640 px): the list runs edge to edge (no outer
 * card) through the page padding, so a playing video is the full screen
 * width; from sm up, today's rounded card. The link page pads px-5 / sm:px-8
 * (`bleed`), the dashboard shell's content box p-4 on phones.
 */
const GUTTERS: Record<
  "page" | "shell",
  { list: string; row: RowGutter; navBleed: string; stripEdge: string; stripPad: string }
> = {
  page: {
    list: "-mx-5 sm:mx-0",
    row: { pad: "px-5 sm:px-3", bleed: "-mx-5 sm:mx-0", controls: "px-5 sm:px-0" },
    navBleed: "-mx-5 px-5 sm:-mx-8 sm:px-8",
    stripEdge: "-mx-5 sm:-mx-8",
    stripPad: "px-5 sm:px-8",
  },
  shell: {
    list: "-mx-4 sm:mx-0",
    row: { pad: "px-4 sm:px-3", bleed: "-mx-4 sm:mx-0", controls: "px-4 sm:px-0" },
    navBleed: "",
    stripEdge: "-mx-4 sm:mx-0",
    stripPad: "px-4 sm:px-0",
  },
};

/** scroll-margin-top = the live sticky height (strip or day tabs) + 8 px. */
const SCROLL_MARGIN = "scroll-mt-[calc(var(--twa-sticky-h,0px)+8px)]";

function isPhone(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.(PHONE_QUERY).matches);
}

/** A day with one exercise starts with its row open (it has no workout mode). */
const openKeysFor = (day: ViewDay | undefined): string[] =>
  day && day.exercises.length === 1 ? [day.exercises[0].key] : [];

/**
 * THE programme view, used in three places: the private link page
 * (/p/<token>), the client's own programme page and the staff "view as
 * client" preview. Notes in a khaki box, day tabs, a "video first" list (the
 * video's real thumbnail on every row: a tap opens the row and plays it,
 * muted), and workout mode INSIDE that list (components/workout,
 * useProgrammeWorkout): "Training now?" under the day heading starts it, one
 * sticky strip replaces the sticky tabs, the open row gets tick buttons, a
 * ring timer for timed rows and the Up next card, and Finish leaves a
 * "<Day> done" card. A day with one exercise has no workout mode: its row
 * starts open with one "Mark as done today". No exercise totals anywhere. The
 * selected day lives in the URL as a NUMBER (?day=2), never as an id: day ids
 * change on every Save.
 */
export default function ProgrammeView({
  lang,
  notes,
  days,
  initialDay = 0,
  syncUrl = true,
  bleed = false,
  beforeDays,
  workoutScope,
}: {
  lang: Lang;
  notes: string | null;
  days: ViewDay[];
  /** From ?day=N (0-based here). */
  initialDay?: number;
  /** Keep ?day=N in the address bar as days change. */
  syncUrl?: boolean;
  /**
   * The link page's gutters (px-5 / sm:px-8): the sticky bars span them to the
   * screen edges. Without it, the dashboard shell's (p-4 on phones).
   */
  bleed?: boolean;
  /** Rendered between the notes and the days (the dashboard's monthly review action). */
  beforeDays?: ReactNode;
  /**
   * Where the workout keeps its progress on this device: the program id on the
   * client's dashboard, a hash of the link token on the link page; null =
   * staff view-as-client, kept in memory only.
   */
  workoutScope?: string | null;
}) {
  const [dayIndex, setDayIndex] = useState(() => (initialDay >= 0 && initialDay < days.length ? initialDay : 0));
  const [openKeys, setOpenKeys] = useState<string[]>(() => openKeysFor(days[dayIndex]));
  const [lastOpened, setLastOpened] = useState<string | null>(null);
  /** Browse mode: the row whose video plays (its thumbnail was tapped); closing that row stops it. */
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const workout = useProgrammeWorkout({ days, scope: workoutScope ?? null });
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const handledScroll = useRef(0);
  const day = days[dayIndex] ?? days[0];
  const gutters = GUTTERS[bleed ? "page" : "shell"];
  /** Workout mode on the shown day (its session), or null. */
  const here: WorkoutRun | null = workout.run && workout.run.dayIndex === dayIndex ? workout.run : null;
  /** A workout running on another day. */
  const elsewhere: WorkoutRun | null = workout.run && !here ? workout.run : null;

  /**
   * Bring `el` back into view when its top sits above the screen or UNDER the
   * stuck day tabs (the tab bar never covers the row or heading being read).
   */
  function revealBelowTabs(el: HTMLElement | null | undefined) {
    if (!el) return;
    const nav = navRef.current?.getBoundingClientRect();
    // The bar only covers content while it is stuck at the top of the screen.
    const covered = nav && nav.top <= 1 ? nav.bottom : 0;
    const top = el.getBoundingClientRect().top;
    if (top < covered + 4) window.scrollBy({ top: top - covered - 8 });
  }

  // Browse mode: after a tap opened a row (and on a phone closed the one above
  // it), keep the tapped row where the finger was, fully visible below the tabs.
  useEffect(() => {
    if (lastOpened) revealBelowTabs(rowRefs.current.get(lastOpened));
  }, [lastOpened]);

  /** --twa-sticky-h on the root: the sticky strip (workout mode) or the sticky day tabs, measured live. */
  const syncStickyHeight = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const el = stripRef.current ?? (days.length > 1 ? navRef.current : null);
    root.style.setProperty("--twa-sticky-h", `${el ? Math.ceil(el.getBoundingClientRect().height) : 0}px`);
  }, [days.length]);

  const inWorkoutHere = here !== null;
  useLayoutEffect(() => {
    syncStickyHeight();
    const el = stripRef.current ?? (days.length > 1 ? navRef.current : null);
    if (!el || typeof ResizeObserver === "undefined") return;
    // The strip grows while its Finish / Discard panel is open.
    const observer = new ResizeObserver(() => syncStickyHeight());
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncStickyHeight, inWorkoutHere, dayIndex, days.length]);

  // Workout mode's scroll: in the SAME commit as the row change (iOS Safari has
  // no scroll anchoring, so closing the row above would move the page).
  useLayoutEffect(() => {
    const request = workout.scroll;
    if (!request || request.seq === handledScroll.current) return;
    handledScroll.current = request.seq;
    const target = request.target;
    let el: HTMLElement | null | undefined = null;
    if (target.type === "card") el = rootRef.current?.querySelector<HTMLElement>("[data-twa-upnext]");
    else if (target.dayIndex !== dayIndex) return;
    else if (target.type === "row") el = rowRefs.current.get(days[dayIndex]?.exercises[target.position]?.key ?? "");
    else el = panelRef.current;
    if (!el) return;
    syncStickyHeight();
    el.scrollIntoView({ block: target.type === "card" ? "nearest" : "start", behavior: "instant" });
    // The tapped control went away with the step (Finish, Next exercise): focus follows the flow.
    const active = document.activeElement;
    if (target.type !== "card" && (!active || active === document.body)) {
      const next =
        target.type === "row"
          ? el.querySelector<HTMLElement>("button[aria-expanded]")
          : el.querySelector<HTMLElement>("[data-twa-done], [data-twa-now] button");
      next?.focus({ preventScroll: true });
    }
  }, [workout.scroll, dayIndex, days, syncStickyHeight]);

  function selectDay(index: number, reveal = true) {
    if (index === dayIndex) return;
    setDayIndex(index);
    setOpenKeys(openKeysFor(days[index]));
    setLastOpened(null);
    setPlayingKey(null);
    workout.resetUi();
    if (syncUrl) {
      try {
        const url = new URL(window.location.href);
        const param = dayParamFor(index);
        if (param) url.searchParams.set("day", param);
        else url.searchParams.delete("day");
        // `null` state lets Next's patched replaceState adopt the new URL (a
        // later router.refresh, e.g. the language toggle, keeps ?day).
        window.history.replaceState(null, "", url);
      } catch {
        /* the tab still changes */
      }
    }
    // Tabs stuck at the top while far down the list: start the new day at its heading, right below the tabs.
    if (reveal) revealBelowTabs(panelRef.current);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next =
      event.key === "ArrowRight" ? (index + 1) % days.length
        : event.key === "ArrowLeft" ? (index - 1 + days.length) % days.length
          : event.key === "Home" ? 0
            : event.key === "End" ? days.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    selectDay(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }

  /**
   * Browse mode: open a row; `play` (its thumbnail was tapped) also starts its
   * video. On a phone the previously open row closes, which unmounts (stops)
   * its video; any row that stays open but is no longer the playing one falls
   * back to its facade, so only one video ever plays.
   */
  function openRow(key: string, play: boolean) {
    const keys = isPhone() ? [key] : openKeys.includes(key) ? openKeys : [...openKeys, key];
    setOpenKeys(keys);
    setPlayingKey((current) => (play ? key : current && keys.includes(current) ? current : null));
    setLastOpened(key);
  }

  /** Browse mode, the name area: open (without playing) or close the row; closing stops its video. */
  function toggle(key: string) {
    if (!openKeys.includes(key)) {
      openRow(key, false);
      return;
    }
    setOpenKeys((keys) => keys.filter((k) => k !== key));
    setPlayingKey((current) => (current === key ? null : current));
    setLastOpened(null);
  }

  /** Start workout (and "Start this day again"): the wake lock is asked first, inside the tap. Browse rows close, their video stops. */
  function startWorkout() {
    workout.start(dayIndex);
    setOpenKeys([]);
    setPlayingKey(null);
    setLastOpened(null);
  }

  /** "Go back to it": the running day, its open row (or the current one), scrolled to. */
  function goBackToRun() {
    if (!elsewhere) return;
    selectDay(elsewhere.dayIndex, false);
    workout.jump();
  }

  /** Every row's li by its key (the scroll targets). */
  function registerRow(key: string, el: HTMLLIElement | null) {
    if (el) rowRefs.current.set(key, el);
    else rowRefs.current.delete(key);
  }

  const single = day ? day.exercises.length === 1 : false;
  const done = workout.doneFor(dayIndex);
  const last = workout.ready ? workout.lastFor(dayIndex) : null;
  const lastText = last ? lastDoneText(lang, last, workout.now) : null;

  let status: ReactNode = null;
  if (day && !here) {
    if (single) {
      status = done ? (
        <DoneCard lang={lang} entry={done} dayTitle={day.title} />
      ) : lastText ? (
        <LastDoneLine text={lastText} />
      ) : null;
    } else if (day.exercises.length > 1) {
      status = (
        <>
          {done && (
            <DoneCard lang={lang} entry={done} dayTitle={day.title} onAgain={elsewhere ? undefined : startWorkout} />
          )}
          {elsewhere ? (
            <BusyLine lang={lang} dayTitle={days[elsewhere.dayIndex]?.title ?? ""} onGo={goBackToRun} />
          ) : (
            !done && <TrainingNow lang={lang} onStart={startWorkout} lastDone={lastText} />
          )}
        </>
      );
    }
  }

  return (
    <div ref={rootRef} className="min-w-0" data-twa-programme>
      {!isRichTextEmpty(notes) && <Notes notes={notes} lang={lang} />}

      {beforeDays}

      {!day ? (
        <p className="mt-8 rounded-2xl border border-dashed border-border bg-surface/40 px-5 py-10 text-center text-sm text-subtle-foreground">
          {t(lang, "prog.noExercises")}
        </p>
      ) : (
        <>
          {days.length > 1 && (
            <nav
              ref={navRef}
              aria-label={t(lang, "prog.days")}
              // Fully opaque: nothing of the row scrolling underneath may show through.
              // Workout mode: the strip below is the one sticky bar.
              className={`${here ? "" : "sticky top-0 z-20"} mt-6 border-b border-border bg-background py-2.5 ${gutters.navBleed}`}
            >
              <div
                role="tablist"
                aria-label={t(lang, "prog.days")}
                className="flex min-w-0 gap-1 overflow-x-auto rounded-xl bg-pill p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {days.map((d, index) => (
                  <button
                    key={index}
                    id={`${id}-tab-${index}`}
                    type="button"
                    role="tab"
                    aria-selected={index === dayIndex}
                    aria-controls={`${id}-panel`}
                    tabIndex={index === dayIndex ? 0 : -1}
                    onClick={() => selectDay(index)}
                    onKeyDown={(event) => onTabKeyDown(event, index)}
                    className={`min-h-11 max-w-64 flex-none truncate rounded-lg px-3.5 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                      index === dayIndex ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                    }`}
                    title={d.title}
                  >
                    {d.title}
                  </button>
                ))}
              </div>
            </nav>
          )}

          {here && (
            <WorkoutStrip
              ref={stripRef}
              lang={lang}
              dayTitle={day.title}
              minutes={elapsedMinutes(here.session, Math.max(workout.now, here.session.startedAt))}
              progress={progressFraction(here.session, workout.asks[dayIndex] ?? [])}
              panel={workout.panel}
              onJump={workout.jump}
              onFinish={workout.askFinish}
              onPanel={workout.setPanel}
              onFinishSave={() => workout.act({ type: "finish" })}
              onDiscard={workout.discard}
              edgeClassName={`${days.length > 1 ? "" : "mt-6"} ${gutters.stripEdge}`}
              padClassName={gutters.stripPad}
            />
          )}

          <section
            ref={panelRef}
            id={`${id}-panel`}
            role={days.length > 1 ? "tabpanel" : undefined}
            aria-labelledby={days.length > 1 ? `${id}-tab-${dayIndex}` : undefined}
            className={`mt-5 min-w-0 ${SCROLL_MARGIN}`}
          >
            <h2 className="break-words font-display text-2xl font-extrabold leading-[1.1] text-foreground [overflow-wrap:anywhere]">
              {day.title}
            </h2>

            {/* "Training now?", "A workout is running on …", "<Day> done", "Last done …". */}
            {status && <div className="mt-3.5 flex flex-col gap-3">{status}</div>}

            {!here && day.exercises.length > 0 && (
              <p className="mt-4 text-[13px] leading-snug text-muted-foreground">{t(lang, "view.tapHint")}</p>
            )}

            <ol
              key={dayIndex}
              className={`${here ? "mt-4" : "mt-2"} border-y border-border bg-surface sm:overflow-hidden sm:rounded-2xl sm:border ${gutters.list}`}
            >
              {here ? (
                <WorkoutRows
                  lang={lang}
                  day={day}
                  dayIndex={dayIndex}
                  run={here}
                  workout={workout}
                  gutter={gutters.row}
                  registerRow={registerRow}
                />
              ) : single ? (
                <SingleRow
                  lang={lang}
                  exercise={day.exercises[0]}
                  ask={workout.asks[dayIndex]?.[0]}
                  open={openKeys.includes(day.exercises[0].key)}
                  playing={playingKey === day.exercises[0].key && openKeys.includes(day.exercises[0].key)}
                  doneToday={workout.doneToday(dayIndex)}
                  onToggle={() => toggle(day.exercises[0].key)}
                  onPlay={() => openRow(day.exercises[0].key, true)}
                  onMark={() => workout.toggleDoneToday(dayIndex)}
                  rowRef={(el) => registerRow(day.exercises[0].key, el)}
                  gutter={gutters.row}
                />
              ) : (
                day.exercises.map((exercise, index) => (
                  <Row
                    key={exercise.key}
                    exercise={exercise}
                    first={index === 0}
                    open={openKeys.includes(exercise.key)}
                    playing={playingKey === exercise.key && openKeys.includes(exercise.key)}
                    onToggle={() => toggle(exercise.key)}
                    onPlay={() => openRow(exercise.key, true)}
                    rowRef={(el) => registerRow(exercise.key, el)}
                    gutter={gutters.row}
                    lang={lang}
                  />
                ))
              )}
            </ol>
          </section>
        </>
      )}
    </div>
  );
}

function Notes({ notes, lang }: { notes: string | null; lang: Lang }) {
  const long = useMemo(() => richTextToPlain(notes).length > NOTES_FOLD_CHARS, [notes]);
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const folded = long && !expanded;
  return (
    <section className="mt-5 min-w-0 rounded-2xl bg-brand-tint p-4 sm:p-5" data-twa-notes>
      <p className="text-sm font-bold text-brand">{t(lang, "prog.notesFrom")}</p>
      <div
        id={bodyId}
        className={`relative mt-1.5 ${folded ? "max-h-[7.4rem] overflow-hidden" : ""}`}
      >
        <RichText value={notes} size="base" className="text-foreground" />
        {folded && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-brand-tint to-transparent"
          />
        )}
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {expanded ? t(lang, "view.showLess") : t(lang, "view.readMore")}
        </button>
      )}
    </section>
  );
}

/** Browse mode: a row as today (video facade + the full coaching text when open). */
function Row({
  exercise,
  first,
  open,
  playing,
  onToggle,
  onPlay,
  rowRef,
  gutter,
  lang,
}: {
  exercise: ViewExercise;
  first: boolean;
  open: boolean;
  /** Open AND its thumbnail was tapped: the panel's player starts (muted) right away. */
  playing: boolean;
  /** The name area: open / close without playing. */
  onToggle: () => void;
  /** The thumbnail: open the row and play its video. */
  onPlay: () => void;
  rowRef: (el: HTMLLIElement | null) => void;
  gutter: RowGutter;
  lang: Lang;
}) {
  const content = useMemo(() => coachingContent(exercise.instructions), [exercise.instructions]);
  const videoId = exercise.videoId;
  const expandable = Boolean(videoId) || Boolean(exercise.externalUrl) || content.sections.length > 0;

  return (
    <RowShell
      rowRef={rowRef}
      first={first}
      gutter={gutter}
      expandable={expandable}
      open={open}
      onToggle={onToggle}
      thumb={
        <ExerciseThumb videoId={videoId} onPlay={onPlay} playLabel={t(lang, "prog.playVideo", { name: exercise.name })} />
      }
      head={<RowHeadText lang={lang} name={exercise.name} dose={doseLine(lang, exercise.dose)} optional={content.optional} />}
    >
      <div className={`space-y-3 pb-4 ${gutter.pad}`} data-twa-panel>
        {videoId && (
          <div className="space-y-1.5">
            <RowVideo
              // A thumbnail tap remounts the player straight into playing,
              // and back to its facade when another row's video starts.
              key={`${videoId}-${playing ? "play" : "facade"}`}
              lang={lang}
              exercise={exercise}
              videoId={videoId}
              autoplay={playing}
              gutter={gutter}
            />
            <p className="text-xs text-muted-foreground">{t(lang, "view.playsInline")}</p>
          </div>
        )}
        {exercise.externalUrl && (
          <a
            href={exercise.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            {t(lang, "prog.watchDemo")} <span aria-hidden>↗</span>
          </a>
        )}
        <CoachingView content={content} lang={lang} />
      </div>
    </RowShell>
  );
}

/** A day with one exercise: no workout mode; the row starts open with one "Mark as done today". */
function SingleRow({
  lang,
  exercise,
  ask,
  open,
  playing,
  doneToday,
  onToggle,
  onPlay,
  onMark,
  rowRef,
  gutter,
}: {
  lang: Lang;
  exercise: ViewExercise;
  ask: ExerciseAsk | undefined;
  open: boolean;
  playing: boolean;
  doneToday: boolean;
  onToggle: () => void;
  onPlay: () => void;
  onMark: () => void;
  rowRef: (el: HTMLLIElement | null) => void;
  gutter: RowGutter;
}) {
  if (!ask) return null;
  return (
    <RowShell
      rowRef={rowRef}
      first
      gutter={gutter}
      expandable
      open={open}
      onToggle={onToggle}
      thumb={
        <ExerciseThumb
          videoId={exercise.videoId}
          complete={doneToday}
          onPlay={onPlay}
          playLabel={t(lang, "prog.playVideo", { name: exercise.name })}
        />
      }
      head={
        <RowHeadText
          lang={lang}
          name={exercise.name}
          dose={doseLine(lang, exercise.dose)}
          optional={ask.optional}
          complete={doneToday}
        />
      }
    >
      <WorkoutRowBody
        lang={lang}
        exercise={exercise}
        ask={ask}
        gutter={gutter}
        playing={playing}
        ticks={<TickButtons lang={lang} ask={ask} count={doneToday ? 1 : 0} oneExerciseDay onTick={onMark} />}
      />
    </RowShell>
  );
}

/** Workout mode: the running day's rows (ticks, ring timer, Up next card, skipped optional rows). */
function WorkoutRows({
  lang,
  day,
  dayIndex,
  run,
  workout,
  gutter,
  registerRow,
}: {
  lang: Lang;
  day: ViewDay;
  dayIndex: number;
  run: WorkoutRun;
  workout: ProgrammeWorkout;
  gutter: RowGutter;
  registerRow: (key: string, el: HTMLLIElement | null) => void;
}) {
  const s = run.session;
  const asks = workout.asks[dayIndex] ?? [];
  const now = Math.max(workout.now, s.startedAt);
  const card = upNextView(s, asks);

  return (
    <>
      {day.exercises.map((exercise, i) => {
        const ask = asks[i];
        if (!ask) return null;
        const first = i === 0;
        if (s.hidden[i]) {
          return (
            <SkippedRow
              key={exercise.key}
              lang={lang}
              name={exercise.name}
              first={first}
              gutter={gutter}
              onUndo={() => workout.act({ type: "unhide", position: i })}
            />
          );
        }
        const count = s.ticks[i] ?? 0;
        const complete = isComplete(s, asks, i);
        const open = s.open === i;
        const timer = ask.kind === "time" ? timerState(s, asks, i, now) : null;
        const myCard = open && card && card.from === i ? card : null;
        const target = myCard && myCard.target !== null ? (day.exercises[myCard.target] ?? null) : null;
        const leftover = myCard && myCard.leftover !== null ? (day.exercises[myCard.leftover] ?? null) : null;
        const held = s.upNext?.held ?? true;
        return (
          <RowShell
            key={exercise.key}
            rowRef={(el) => registerRow(exercise.key, el)}
            first={first}
            tinted={Boolean(myCard) || timer?.phase === "extra"}
            gutter={gutter}
            expandable
            open={open}
            onToggle={() => workout.toggle(i)}
            thumb={
              <ExerciseThumb
                videoId={exercise.videoId}
                complete={complete}
                onPlay={() => workout.play(i)}
                playLabel={t(lang, "prog.playVideo", { name: exercise.name })}
              />
            }
            head={
              <RowHeadText
                lang={lang}
                name={exercise.name}
                dose={doseLine(lang, exercise.dose)}
                optional={ask.optional}
                complete={complete}
                partial={!open && count > 0 && !complete ? t(lang, "wo.partial", { n: count, total: ask.units }) : null}
              />
            }
          >
            <WorkoutRowBody
              lang={lang}
              exercise={exercise}
              ask={ask}
              gutter={gutter}
              playing={workout.playing === i}
              ring={
                timer && (
                  <RingTimer
                    lang={lang}
                    ask={ask}
                    state={timer}
                    unit={timedUnit(s, asks, i)}
                    ticks={count}
                    onPress={() => workout.ring(i)}
                  />
                )
              }
              ticks={<TickButtons lang={lang} ask={ask} count={count} onTick={(box) => workout.tick(i, box)} />}
              skip={
                ask.optional && !complete && !myCard ? (
                  <button
                    type="button"
                    onClick={() => workout.act({ type: "skipOptional", position: i })}
                    className="-mt-1.5 inline-flex min-h-11 items-center self-start text-sm font-semibold text-muted-foreground underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    {t(lang, "wo.skipToday")}
                  </button>
                ) : null
              }
              card={
                myCard && (
                  <UpNextCard
                    lang={lang}
                    kind={myCard.kind}
                    target={target}
                    leftoverName={leftover?.name ?? null}
                    fraction={workout.reducedMotion ? 0 : upNextFraction(s, asks, now)}
                    counting={myCard.counts && !held && !workout.reducedMotion}
                    held={held}
                    onHold={workout.hold}
                    onNext={workout.next}
                    onFinish={() => workout.act({ type: "finish" })}
                    onSkipOptional={() => {
                      if (myCard.target !== null) workout.act({ type: "skipOptional", position: myCard.target });
                    }}
                    onDoIt={() => {
                      if (myCard.target !== null) workout.act({ type: "acceptOptional", position: myCard.target });
                    }}
                    onGoBack={() => {
                      if (myCard.leftover !== null) workout.act({ type: "open", position: myCard.leftover });
                    }}
                  />
                )
              }
            />
          </RowShell>
        );
      })}
    </>
  );
}
