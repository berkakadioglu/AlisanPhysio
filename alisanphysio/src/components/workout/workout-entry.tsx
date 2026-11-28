"use client";

/**
 * Workout mode's way in, full width under the day heading of the programme
 * view: the "Start workout" button, or, when this day has a session to pick
 * up (on this phone), the resume card (Continue / Start over). It owns the
 * day's session (use-workout-session) and the full-screen overlay.
 *
 * - Storage is read after mount: the server (and hydration) always render
 *   the Start button.
 * - History: opening adds ?workout=1 with history.pushState(null, ...) (Next
 *   keeps its router state, no refetch; ?day=N and the rest stay). The
 *   browser / OS back closes the workout with the progress kept. Closing from
 *   the UI goes back over our own entry (none left behind); a page LOADED
 *   with ?workout=1 has no entry of ours, so closing replaces the URL instead.
 *   Loading such a URL opens the workout of the selected day (the mounted
 *   entry): straight into the exercise if there is something to resume.
 * - The screen stays on (Screen Wake Lock) while the workout is open.
 */
import { useEffect, useRef, useState } from "react";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay } from "@/lib/programme-view";
import { dayIndexFromParam } from "@/lib/share-link";
import { canResume, resumeInfo, type WorkoutSession } from "@/lib/workout";
import { useWakeLock } from "./use-wake-lock";
import { useWorkoutSession } from "./use-workout-session";
import WorkoutOverlay from "./workout-overlay";
import { ProgressBar, Thumb } from "./workout-parts";

export interface WorkoutEntryProps {
  lang: Lang;
  /** The selected day of the programme view. */
  day: ViewDay;
  /** 1-based day number (the storage key and ?day=N use it). */
  dayNumber: number;
  /** Storage scope: program id (dashboard) or a token hash (link page); null = in memory only (view-as-client). */
  scope: string | null;
  /** The overlay opened: the programme view closes its rows, so no list video keeps playing behind it. */
  onOpen?: () => void;
}

type View = "closed" | "start" | "workout";

const PARAM = "workout";

function urlHasWorkout(): boolean {
  try {
    return new URL(window.location.href).searchParams.get(PARAM) === "1";
  } catch {
    return false;
  }
}

/** The 0-based day index of the current URL's ?day=N (no or a bad value is the first day). */
function urlDayIndex(): number {
  try {
    return dayIndexFromParam(new URL(window.location.href).searchParams.get("day"), Number.MAX_SAFE_INTEGER);
  } catch {
    return 0;
  }
}

/** Add ?workout=1 as a new history entry; false when it was already there (or history refused). */
function pushWorkoutUrl(): boolean {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get(PARAM) === "1") return false;
    url.searchParams.set(PARAM, "1");
    // `null` state: Next's patched pushState copies its router state into the
    // new entry and only updates the URL (no refetch, no reload).
    window.history.pushState(null, "", url);
    return true;
  } catch {
    return false;
  }
}

/** Drop ?workout=1 from the current entry (a page loaded with it has no entry of ours to go back over). */
function replaceWithoutWorkout() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(PARAM)) return;
    url.searchParams.delete(PARAM);
    window.history.replaceState(null, "", url);
  } catch {
    /* the workout is closed either way */
  }
}

export default function WorkoutEntry({ lang, day, dayNumber, scope, onOpen }: WorkoutEntryProps) {
  const api = useWorkoutSession({ day, dayNumber, scope });
  const { session, ready, step, begin, clear, tick } = api;
  const [view, setView] = useState<View>("closed");
  const open = view !== "closed";
  const { requestWakeLock, releaseWakeLock } = useWakeLock(open);
  const startRef = useRef<HTMLButtonElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  /** Mirrors `open` for the popstate handler (set in handlers, never in render). */
  const openRef = useRef(false);
  /** The current history entry is one we pushed (closing goes back over it). */
  const pushedRef = useRef(false);
  const hasExercises = day.exercises.length > 0;
  const resumable = session !== null && canResume(session);

  function show(next: "start" | "workout", push: boolean) {
    if (push) pushedRef.current = pushWorkoutUrl() || pushedRef.current;
    openRef.current = true;
    onOpen?.();
    tick();
    setView(next);
  }

  /** Close the overlay, progress kept (a finished session is forgotten). */
  function hide(current: WorkoutSession | null) {
    openRef.current = false;
    releaseWakeLock();
    step({ type: "pause" });
    if (current && current.finishedAt !== null) clear();
    setView("closed");
  }

  /** Closing from the workout's own buttons (X, Leave, Back to program, Escape). */
  function close() {
    if (!openRef.current) return;
    hide(session);
    if (pushedRef.current) {
      pushedRef.current = false;
      try {
        window.history.back();
      } catch {
        replaceWithoutWorkout();
      }
    } else {
      replaceWithoutWorkout();
    }
  }

  // Back / forward: a popstate without ?workout=1 closes the workout (progress
  // kept); forward onto this day's ?workout=1 opens it again.
  const onPopState = useRef<() => void>(() => {});
  useEffect(() => {
    onPopState.current = () => {
      const has = urlHasWorkout();
      if (openRef.current && !has) {
        pushedRef.current = false;
        hide(session);
      } else if (!openRef.current && has && hasExercises && urlDayIndex() === dayNumber - 1) {
        pushedRef.current = true;
        requestWakeLock();
        show(resumable ? "workout" : "start", false);
      }
    };
  });
  useEffect(() => {
    const handler = () => onPopState.current();
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);

  // A page loaded with ?workout=1 opens this (the selected) day's workout once storage was read.
  const urlChecked = useRef(false);
  useEffect(() => {
    if (!ready || urlChecked.current) return;
    urlChecked.current = true;
    if (!hasExercises || !urlHasWorkout()) return;
    pushedRef.current = false;
    openRef.current = true;
    requestWakeLock();
    onOpen?.();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setView(resumable ? "workout" : "start");
  }, [ready, hasExercises, resumable, requestWakeLock, onOpen]);

  // Focus returns to the way in (Start, or Continue on the resume card) after the workout closes.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) (continueRef.current ?? startRef.current)?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  if (!hasExercises) return null;

  function onStart() {
    requestWakeLock();
    show("start", true);
  }

  function onContinue() {
    requestWakeLock();
    show("workout", true);
  }

  function onStartOver() {
    requestWakeLock();
    clear();
    show("start", true);
  }

  function onBegin() {
    requestWakeLock();
    begin();
    setView("workout");
  }

  const info = resumable && session ? resumeInfo(session) : null;
  const current = info ? day.exercises[info.index] : null;

  return (
    <div data-twa-workout-entry>
      {info && current ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-3.5" data-twa-workout-resume>
          <div className="flex items-center gap-3">
            <Thumb videoId={current.videoId} className="h-[45px] w-20 rounded-lg" />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[13px] text-muted-foreground">{t(lang, "wo.resumeTitle")}</span>
              <span className="break-words text-base font-bold leading-[1.3] text-foreground [overflow-wrap:anywhere]">
                {info.set ? t(lang, "wo.resumeSet", { name: current.name, n: info.set }) : current.name}
              </span>
            </span>
          </div>
          <ProgressBar fraction={info.fraction} label={t(lang, "wo.progress")} />
          <div className="flex gap-2">
            <button
              ref={continueRef}
              type="button"
              onClick={onContinue}
              className="min-h-[50px] min-w-0 flex-1 rounded-[14px] bg-brand-solid px-4 text-base font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {t(lang, "wo.continue")}
            </button>
            <button
              type="button"
              onClick={onStartOver}
              className="min-h-[50px] flex-none rounded-[14px] border border-border px-4 text-[15px] font-semibold text-foreground transition hover:border-foreground/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {t(lang, "wo.startOver")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            ref={startRef}
            type="button"
            onClick={onStart}
            className="flex min-h-[58px] w-full items-center justify-center gap-2.5 rounded-2xl bg-brand-solid px-4 text-[17px] font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="size-[18px] flex-none">
              <path d="M8 5v14l11-7z" />
            </svg>
            {t(lang, "wo.start")}
          </button>
          <p className="mt-2 text-center text-[13px] text-muted-foreground">{t(lang, "wo.startHint")}</p>
        </>
      )}

      {view !== "closed" && (
        <WorkoutOverlay lang={lang} day={day} api={api} view={view} onClose={close} onBegin={onBegin} />
      )}
    </div>
  );
}
