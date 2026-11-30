"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { t, type Lang } from "@/lib/i18n";
import { dayCardStatus, dayIndexOrList, notesHash, screenDay, screenHref } from "@/lib/day-list";
import type { ViewDay } from "@/lib/programme-view";
import { isRichTextEmpty } from "@/lib/rich-text";
import { elapsedMinutes, progressFraction, unfinishedRequired } from "@/lib/workout";
import { useProgrammeWorkout, type WorkoutRun } from "@/components/workout/use-programme-workout";
import WorkoutStrip from "@/components/workout/workout-strip";
import { BusyLine, DoneCard, LastDoneLine, TrainingNow } from "@/components/workout/day-status";
import WorkoutRows from "@/components/workout/workout-rows";
import type { RowGutter } from "@/components/workout/workout-row";
import { lastDoneText } from "@/components/workout/workout-text";
import { readNotesSeen, writeNotesSeen } from "@/components/workout/workout-storage";
import { BrowseRow, SingleRow } from "./browse-rows";
import DayBar from "./day-bar";
import { DayCard } from "./day-cards";
import ProgrammeNotes from "./programme-notes";

/** Phones: only one exercise open at a time (browse mode). */
const PHONE_QUERY = "(max-width: 767px)";

/**
 * The side gutters. Phones (< 640 px): the list runs edge to edge (no outer
 * card) through the page padding, so a playing video is the full screen
 * width; from sm up, today's rounded card. The link page pads px-5 / sm:px-8
 * (`bleed`), the dashboard shell's content box p-4 on phones.
 */
const GUTTERS: Record<
  "page" | "shell",
  { list: string; row: RowGutter; barBleed: string; stripEdge: string; stripPad: string }
> = {
  page: {
    list: "-mx-5 sm:mx-0",
    row: { pad: "px-5 sm:px-3", bleed: "-mx-5 sm:mx-0" },
    barBleed: "-mx-5 px-5 sm:-mx-8 sm:px-8",
    stripEdge: "-mx-5 sm:-mx-8",
    stripPad: "px-5 sm:px-8",
  },
  shell: {
    list: "-mx-4 sm:mx-0",
    row: { pad: "px-4 sm:px-3", bleed: "-mx-4 sm:mx-0" },
    barBleed: "",
    stripEdge: "-mx-4 sm:mx-0",
    stripPad: "px-4 sm:px-0",
  },
};

/** scroll-margin-top = the live sticky height (strip or day bar) + 8 px. */
const SCROLL_MARGIN = "scroll-mt-[calc(var(--twa-sticky-h,0px)+8px)]";

function isPhone(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.(PHONE_QUERY).matches);
}

/** A day with one exercise starts with its row open (it has no workout mode). */
const openKeysFor = (day: ViewDay | undefined): string[] =>
  day && day.exercises.length === 1 ? [day.exercises[0].key] : [];

/**
 * A new day screen starts at the view's top: when the page sits below it,
 * the view's top comes up to the screen's top (the page chrome above stays
 * when it is in view).
 */
function scrollToTopOf(el: HTMLElement | null) {
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY;
  if (window.scrollY > top) window.scrollTo({ top, behavior: "instant" });
}

/**
 * Back on the list: the card that opened the day sits where it was on the
 * screen (the notes above may have folded meanwhile, so not by scrollY).
 * Without one (a ?day=N link, then All days) the list starts at the top.
 */
function restoreListAt(card: HTMLElement | null | undefined, top: number | null) {
  if (!card || top === null) {
    window.scrollTo({ top: 0, behavior: "instant" });
    return;
  }
  const settle = () => {
    const delta = card.getBoundingClientRect().top - top;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
  };
  settle();
  // After a back gesture the browser restores the entry's own scroll position
  // too (iOS Safari has no scroll anchoring): settle once more before the paint.
  window.requestAnimationFrame?.(settle);
}

/**
 * THE programme view, used in three places: the private link page
 * (/p/<token>), the client's own programme page and the staff "view as
 * client" preview.
 *
 * A programme with 2+ days opens on its DAY LIST (the page's header, Alişan's
 * notes, `beforeDays`, "Which day today?" and one card per day with its
 * status line). A card opens that day's SCREEN: a sticky bar with "‹ All
 * days" (and the day title once the heading has scrolled away), the day
 * heading, the status block ("Training now?", the done card, the busy line,
 * Last done), the rows, then "Other days". The address says which screen:
 * no `day` = the list, ?day=N = day N (a NUMBER, never an id: day ids change
 * on every Save). Opening a day from the list pushes a history entry, so the
 * phone's back gesture returns to the list; switching days replaces it. A
 * programme with one day has no list and no bar: header, notes and its day.
 *
 * The rows are "video first" (the video's real thumbnail on every row: a tap
 * opens the row and plays it) and workout mode runs INSIDE them
 * (components/workout, useProgrammeWorkout): Start under the heading, the
 * sticky strip replaces the bar (with its own "‹"), the open row gets tick
 * buttons, a ring timer and the Up next card, Finish leaves a "<Day> done"
 * card. Leaving for the list keeps the run (its card says In progress). A day
 * with one exercise has no workout mode: its row starts open with one "Mark
 * as done today". No exercise counts or totals anywhere.
 */
export default function ProgrammeView({
  lang,
  notes,
  days,
  initialDay = null,
  syncUrl = true,
  bleed = false,
  header,
  beforeDays,
  workoutScope,
}: {
  lang: Lang;
  notes: string | null;
  days: ViewDay[];
  /**
   * The day ?day=N asked for (0-based here; lib/day-list dayIndexOrList).
   * null, missing or out of range: the day list (a programme with 2+ days).
   */
  initialDay?: number | null;
  /** Keep ?day=N in the address bar (and in the history) as screens change. */
  syncUrl?: boolean;
  /**
   * The link page's gutters (px-5 / sm:px-8): the sticky bars span them to the
   * screen edges. Without it, the dashboard shell's (p-4 on phones).
   */
  bleed?: boolean;
  /**
   * The page's own heading (month, title, back link): shown with the day list
   * (and on a one-day programme), not on a day screen, which starts with its
   * bar. The day heading is then the screen's h1.
   */
  header?: ReactNode;
  /** Rendered between the notes and the days (the dashboard's monthly review action). */
  beforeDays?: ReactNode;
  /**
   * Where the workout keeps its progress on this device: the program id on the
   * client's dashboard, a hash of the link token on the link page; null =
   * staff view-as-client, kept in memory only. The notes fold uses it too.
   */
  workoutScope?: string | null;
}) {
  const multi = days.length > 1;
  const [screen, setScreen] = useState<number | null>(() => screenDay(days.length, initialDay));
  /** The day on screen (0-based), or null: the day list (2+ days only). */
  const dayIndex = screenDay(days.length, screen);
  const [openKeys, setOpenKeys] = useState<string[]>(() => openKeysFor(dayIndex === null ? undefined : days[dayIndex]));
  const [lastOpened, setLastOpened] = useState<string | null>(null);
  /** The bar shows the day title (the heading scrolled out of view). */
  const [titleInBar, setTitleInBar] = useState(false);
  /** The notes hash seen before a day was opened on this visit (memory; storage below). */
  const [seenNotes, setSeenNotes] = useState<string | null>(null);
  const workout = useProgrammeWorkout({ days, scope: workoutScope ?? null });
  const scope = workoutScope ?? null;
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const barRef = useRef<HTMLElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const cardRefs = useRef(new Map<number, HTMLButtonElement>());
  const handledScroll = useRef(0);
  /** The day entry on screen was pushed by this view on top of the list's entry: "All days" goes back. */
  const pushed = useRef(false);
  const everPushed = useRef(false);
  /** The list card that opened a day, and its top on the screen then. */
  const listAnchor = useRef<{ index: number; top: number } | null>(null);
  /** What the next screen change does once it is committed (scroll, focus). */
  const pendingNav = useRef<{ scroll: "top" | "list" | null; focus: "heading" | number | null } | null>(null);
  const day = dayIndex === null ? undefined : days[dayIndex];
  const gutters = GUTTERS[bleed ? "page" : "shell"];
  /** Workout mode on the shown day (its session), or null. */
  const here: WorkoutRun | null = workout.run && dayIndex !== null && workout.run.dayIndex === dayIndex ? workout.run : null;
  /** A workout running on another day. */
  const elsewhere: WorkoutRun | null = workout.run && !here ? workout.run : null;
  const listScreen = multi && dayIndex === null;
  /** A day screen of a 2+ day programme in browse mode: the bar (workout mode: the strip). */
  const showBar = multi && day !== undefined && here === null;

  // --- Alişan's notes: in full until a day was opened, then one line ---------

  const hasNotes = !isRichTextEmpty(notes);
  const notesKey = useMemo(() => notesHash(notes), [notes]);
  // Read once, when the workout has read the phone's storage (after mount):
  // the server render and the first paint show the notes in full.
  const storedNotes = useMemo(() => (workout.ready ? readNotesSeen(scope) : null), [workout.ready, scope]);
  const notesFoldable = hasNotes && (seenNotes === notesKey || storedNotes === notesKey);

  function markNotesSeen() {
    if (!hasNotes) return;
    setSeenNotes(notesKey);
    writeNotesSeen(scope, notesKey);
  }

  // A one-day programme has no list: this visit counts as opening its day, the next one starts folded.
  useEffect(() => {
    if (workout.ready && !multi && hasNotes && storedNotes !== notesKey) writeNotesSeen(scope, notesKey);
  }, [workout.ready, multi, hasNotes, storedNotes, notesKey, scope]);

  // --- sticky heights, scrolling ---------------------------------------------

  /**
   * Bring `el` back into view when its top sits above the screen or UNDER the
   * stuck bar (the bar never covers the row or heading being read).
   */
  function revealBelowBar(el: HTMLElement | null | undefined) {
    if (!el) return;
    const bar = (stripRef.current ?? barRef.current)?.getBoundingClientRect();
    // The bar only covers content while it is stuck at the top of the screen.
    const covered = bar && bar.top <= 1 ? bar.bottom : 0;
    const top = el.getBoundingClientRect().top;
    if (top < covered + 4) window.scrollBy({ top: top - covered - 8 });
  }

  // Browse mode: after a tap opened a row (and on a phone closed the one above
  // it), keep the tapped row where the finger was, fully visible below the bar.
  useEffect(() => {
    if (lastOpened) revealBelowBar(rowRefs.current.get(lastOpened));
  }, [lastOpened]);

  /** --twa-sticky-h on the root: the sticky strip (workout mode) or the day bar, measured live; 0 on the list. */
  const syncStickyHeight = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const el = stripRef.current ?? barRef.current;
    root.style.setProperty("--twa-sticky-h", `${el ? Math.ceil(el.getBoundingClientRect().height) : 0}px`);
  }, []);

  const inWorkoutHere = here !== null;
  useLayoutEffect(() => {
    syncStickyHeight();
    const el = stripRef.current ?? barRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    // The strip grows while its Finish / Discard panel is open.
    const observer = new ResizeObserver(() => syncStickyHeight());
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncStickyHeight, inWorkoutHere, dayIndex]);

  // A screen change, once committed: a new day starts at the top with focus on
  // its heading; the list comes back where it was, focus on the day's card.
  // (Before the workout's scroll below, which wins in the same commit.)
  useLayoutEffect(() => {
    const nav = pendingNav.current;
    if (!nav) return;
    pendingNav.current = null;
    if (nav.scroll === "top") scrollToTopOf(rootRef.current);
    else if (nav.scroll === "list") {
      const anchor = listAnchor.current;
      restoreListAt(anchor ? cardRefs.current.get(anchor.index) : null, anchor?.top ?? null);
    }
    if (nav.focus === "heading") headingRef.current?.focus({ preventScroll: true });
    else if (nav.focus !== null) cardRefs.current.get(nav.focus)?.focus({ preventScroll: true });
  }, [dayIndex]);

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

  // The bar's title: only while the day heading is out of view (under the bar or above the screen).
  useEffect(() => {
    const heading = headingRef.current;
    if (!showBar || !heading || typeof IntersectionObserver === "undefined") return;
    const barHeight = Math.ceil(barRef.current?.getBoundingClientRect().height ?? 0);
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setTitleInBar(!entry.isIntersecting && entry.boundingClientRect.top < barHeight);
      },
      { rootMargin: `-${barHeight}px 0px 0px 0px` },
    );
    observer.observe(heading);
    return () => observer.disconnect();
  }, [showBar, dayIndex]);

  // --- screens and the address -------------------------------------------------

  /** The screen change itself: rows closed, the strip's panel and video closed, the bar's title reset. */
  function show(next: number | null) {
    setScreen(next);
    setOpenKeys(openKeysFor(next === null ? undefined : days[next]));
    setLastOpened(null);
    setTitleInBar(false);
    workout.resetUi();
  }

  /** ?day=N for a day, no `day` for the list; the other query parameters stay. True when the address changed. */
  function writeUrl(index: number | null, mode: "push" | "replace"): boolean {
    if (!syncUrl) return false;
    try {
      const href = screenHref(window.location.href, index);
      // `null` state lets Next's patched History API adopt the new URL
      // (useSearchParams, and a later router.refresh such as the language toggle, keep it).
      if (mode === "push") window.history.pushState(null, "", href);
      else window.history.replaceState(null, "", href);
      return true;
    } catch {
      return false; // the screen still changes
    }
  }

  /** A card of the list: a new history entry, so the phone's back gesture returns to the list. */
  function openFromList(index: number) {
    const card = cardRefs.current.get(index);
    listAnchor.current = { index, top: card ? card.getBoundingClientRect().top : 0 };
    markNotesSeen();
    if (writeUrl(index, "push")) {
      pushed.current = true;
      everPushed.current = true;
    }
    pendingNav.current = { scroll: "top", focus: "heading" };
    show(index);
  }

  /** "Other days" and "Go back to it": the same history entry, so back still returns to the list. */
  function switchDay(index: number, toTop = true) {
    if (index === dayIndex) return;
    writeUrl(index, "replace");
    pendingNav.current = toTop ? { scroll: "top", focus: "heading" } : null;
    show(index);
  }

  /** Show the list, focus on the card of the day just left. */
  function toList() {
    pushed.current = false;
    pendingNav.current = { scroll: "list", focus: dayIndex };
    show(null);
  }

  /** "‹ All days" (the bar, the strip): back to the list entry this view pushed, else this entry becomes the list. */
  function allDays() {
    if (syncUrl && pushed.current) {
      window.history.back(); // the popstate listener shows the list
      return;
    }
    writeUrl(null, "replace");
    toList();
  }

  /**
   * The address says which screen: back / forward between the list and a day
   * (`moved`), and once on mount, when the page came back from the router's
   * cache rendered for another address (back to this page from another one).
   */
  const followAddress = useEffectEvent((moved: boolean) => {
    let asked: number | null;
    try {
      asked = dayIndexOrList(new URL(window.location.href).searchParams.get("day"), days.length);
    } catch {
      return;
    }
    if (asked === dayIndex) return;
    if (!moved) {
      show(asked); // the browser keeps its own scroll position for this entry
      return;
    }
    if (asked === null) {
      toList();
      return;
    }
    if (dayIndex === null) markNotesSeen(); // forward again from the list
    pushed.current = everPushed.current;
    pendingNav.current = { scroll: "top", focus: "heading" };
    show(asked);
  });
  useEffect(() => {
    if (!multi || !syncUrl) return;
    // The address bar is the external system here; nothing changes when it matches the server render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    followAddress(false);
    const listener = () => followAddress(true);
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  }, [multi, syncUrl]);

  // --- the day's rows and workout ----------------------------------------------

  /**
   * Browse mode: open a row (its name area or its thumbnail); its player mounts
   * at once (components/youtube-embed decides which one plays). On a phone the
   * previously open row closes, which unmounts its video.
   */
  function openRow(key: string) {
    const keys = isPhone() ? [key] : openKeys.includes(key) ? openKeys : [...openKeys, key];
    setOpenKeys(keys);
    setLastOpened(key);
  }

  /** Browse mode, the name area: open or close the row; closing unmounts its video. */
  function toggle(key: string) {
    if (!openKeys.includes(key)) {
      openRow(key);
      return;
    }
    setOpenKeys((keys) => keys.filter((k) => k !== key));
    setLastOpened(null);
  }

  /** Start workout (and "Start this day again"): the wake lock is asked first, inside the tap. Browse rows close, their video stops. */
  function startWorkout() {
    if (dayIndex === null) return;
    workout.start(dayIndex);
    setOpenKeys([]);
    setLastOpened(null);
  }

  /** "Go back to it": the running day, its open row (or the current one), scrolled to. */
  function goBackToRun() {
    if (!elsewhere) return;
    switchDay(elsewhere.dayIndex, false);
    workout.jump();
  }

  /** Every row's li by its key (the scroll targets). */
  function registerRow(key: string, el: HTMLLIElement | null) {
    if (el) rowRefs.current.set(key, el);
    else rowRefs.current.delete(key);
  }

  /** The list's cards by day index (the list's scroll anchor, focus on the way back). */
  function registerCard(index: number, el: HTMLButtonElement | null) {
    if (el) cardRefs.current.set(index, el);
    else cardRefs.current.delete(index);
  }

  /** A day card's status line: the running day's progress wins over its last log entry. */
  function cardStatus(index: number) {
    const run = workout.run && workout.run.dayIndex === index ? workout.run : null;
    return dayCardStatus({
      ready: workout.ready,
      running: run !== null,
      fraction: run ? progressFraction(run.session, workout.asks[index] ?? []) : 0,
      last: workout.ready ? workout.lastFor(index) : null,
    });
  }

  const single = day ? day.exercises.length === 1 : false;
  const done = dayIndex === null ? null : workout.doneFor(dayIndex);
  const last = workout.ready && dayIndex !== null ? workout.lastFor(dayIndex) : null;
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

  /** With the page's header hidden on a day screen, the day heading is the screen's h1. */
  const DayHeading = header != null && multi ? "h1" : "h2";

  return (
    <div ref={rootRef} className="min-w-0" data-twa-programme data-twa-screen={listScreen ? "list" : "day"}>
      {!(multi && dayIndex !== null) && (
        <>
          {header}
          {hasNotes && <ProgrammeNotes notes={notes} lang={lang} foldable={notesFoldable} />}
          {beforeDays}
        </>
      )}

      {listScreen ? (
        <section aria-labelledby={`${id}-days`} className="mt-7 min-w-0" data-twa-day-list>
          <h2
            id={`${id}-days`}
            className="font-display text-[22px] font-extrabold leading-tight tracking-[-0.01em] text-foreground"
          >
            {t(lang, "view.whichDay")}
          </h2>
          {/* Alişan's order. */}
          <ul className="mt-3 flex flex-col gap-2.5">
            {days.map((d, index) => (
              <li key={index}>
                <DayCard
                  lang={lang}
                  index={index}
                  title={d.title}
                  status={cardStatus(index)}
                  now={workout.now}
                  onOpen={() => openFromList(index)}
                  cardRef={(el) => registerCard(index, el)}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : !day || dayIndex === null ? (
        <p className="mt-8 rounded-2xl border border-dashed border-border bg-surface/40 px-5 py-10 text-center text-sm text-subtle-foreground">
          {t(lang, "prog.noExercises")}
        </p>
      ) : (
        <>
          {showBar && (
            <DayBar
              lang={lang}
              title={day.title}
              showTitle={titleInBar}
              onAllDays={allDays}
              barRef={barRef}
              className={gutters.barBleed}
            />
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
              markCount={unfinishedRequired(here.session, workout.asks[dayIndex] ?? []).length}
              onFinishSave={(markRest) => workout.finishSave(markRest)}
              onDiscard={workout.discard}
              onAllDays={multi ? allDays : undefined}
              edgeClassName={`${multi ? "" : "mt-6"} ${gutters.stripEdge}`}
              padClassName={gutters.stripPad}
            />
          )}

          <section
            ref={panelRef}
            aria-labelledby={`${id}-day`}
            className={`${here ? "" : "mt-5"} min-w-0 ${SCROLL_MARGIN}`}
          >
            {/* Workout mode: the strip names the day; the heading stays for screen readers. */}
            <DayHeading
              ref={headingRef}
              id={`${id}-day`}
              tabIndex={-1}
              className={
                here
                  ? "sr-only"
                  : "break-words font-display text-2xl font-extrabold leading-[1.1] text-foreground outline-none [overflow-wrap:anywhere]"
              }
            >
              {day.title}
            </DayHeading>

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
                  doneToday={workout.doneToday(dayIndex)}
                  onToggle={() => toggle(day.exercises[0].key)}
                  onPlay={() => openRow(day.exercises[0].key)}
                  onMark={() => workout.toggleDoneToday(dayIndex)}
                  rowRef={(el) => registerRow(day.exercises[0].key, el)}
                  gutter={gutters.row}
                />
              ) : (
                day.exercises.map((exercise, index) => (
                  <BrowseRow
                    key={exercise.key}
                    exercise={exercise}
                    first={index === 0}
                    open={openKeys.includes(exercise.key)}
                    onToggle={() => toggle(exercise.key)}
                    onPlay={() => openRow(exercise.key)}
                    rowRef={(el) => registerRow(exercise.key, el)}
                    gutter={gutters.row}
                    lang={lang}
                  />
                ))
              )}
            </ol>
          </section>

          {multi && (
            <section aria-labelledby={`${id}-other`} className="mt-10 min-w-0" data-twa-other-days>
              <h2
                id={`${id}-other`}
                className="font-display text-xl font-extrabold leading-tight tracking-[-0.01em] text-foreground"
              >
                {t(lang, "view.otherDays")}
              </h2>
              <ul className="mt-3 flex flex-col gap-2.5">
                {days.map((d, index) =>
                  index === dayIndex ? null : (
                    <li key={index}>
                      <DayCard
                        lang={lang}
                        index={index}
                        title={d.title}
                        status={cardStatus(index)}
                        now={workout.now}
                        compact
                        onOpen={() => switchDay(index)}
                      />
                    </li>
                  ),
                )}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
