"use client";

/**
 * The full-screen workout (one exercise per screen): portalled to <body>,
 * fixed above everything (the sticky day tabs included). Phones: the whole
 * screen. iPad / desktop (from 640 px): a centred column (max 480 px, full height) over the
 * dimmed page. One modal dialog (use-modal: scroll lock, inert page, focus
 * inside, Tab trapped, Escape) holding the START, EXERCISE or FINISH screen
 * and the exercise screen's sheets.
 *
 * Escape closes an open sheet; else, on the exercise screen, it asks to leave
 * (the Leave sheet, which pauses the timer); elsewhere it closes.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay } from "@/lib/programme-view";
import {
  currentIndex,
  finishStats,
  primaryFor,
  timerElapsed,
  timerPhase,
  type ExerciseAsk,
  type WorkoutSession,
} from "@/lib/workout";
import ExerciseScreen from "./exercise-screen";
import FinishScreen from "./finish-screen";
import StartScreen from "./start-screen";
import { SHEET_SELECTOR, useModal } from "./use-modal";
import { useTicker, type WorkoutSessionApi } from "./use-workout-session";
import { HurtSheet, LeaveSheet, ListSheet, type SheetName } from "./workout-sheets";

/** A running timer below its upper bound: the ring must move. */
function timerTicking(session: WorkoutSession, asks: readonly ExerciseAsk[], now: number): boolean {
  const index = currentIndex(session);
  const ask = asks[index];
  if (!ask || ask.kind !== "time" || session.timer.since === null || session.status[index] === "done") return false;
  const { phase } = timerPhase(ask.lowSec, ask.highSec, timerElapsed(session.timer, now), true);
  return phase === "running" || phase === "target";
}

export default function WorkoutOverlay({
  lang,
  day,
  api,
  view,
  onClose,
  onBegin,
}: {
  lang: Lang;
  day: ViewDay;
  api: WorkoutSessionApi;
  /** "start": the START screen; "workout": the session (exercise or finish). */
  view: "start" | "workout";
  /** Close the workout (progress kept). */
  onClose: () => void;
  /** The START screen's Start: a new session. */
  onBegin: () => void;
}) {
  const { asks, session, now, step, tick } = api;
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [sheet, setSheet] = useState<SheetName | null>(null);

  const screen = view === "workout" && session ? (session.finishedAt !== null ? "finish" : "exercise") : "start";
  const shownSheet = screen === "exercise" ? sheet : null;

  function openSheet(name: SheetName) {
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement ? active : null;
    if (name === "leave") step({ type: "pause" });
    setSheet(name);
  }
  const closeSheet = () => setSheet(null);

  useModal({
    rootRef,
    panelRef,
    onEscape: () => {
      if (shownSheet) closeSheet();
      else if (screen === "exercise") openSheet("leave");
      else onClose();
    },
  });

  // Focus moves into a sheet when it opens, and back to what opened it when it closes.
  const previousSheet = useRef<SheetName | null>(null);
  useEffect(() => {
    const before = previousSheet.current;
    previousSheet.current = shownSheet;
    if (shownSheet && shownSheet !== before) {
      sheetRef.current?.focus({ preventScroll: true });
    } else if (!shownSheet && before) {
      const opener = openerRef.current;
      openerRef.current = null;
      const panel = panelRef.current;
      if (opener?.isConnected && panel?.contains(opener) && !opener.closest(SHEET_SELECTOR)) opener.focus({ preventScroll: true });
      else panel?.focus({ preventScroll: true });
    }
  }, [shownSheet]);

  // Focus never falls out of the dialog (the focused button may have gone, e.g. Start → exercise).
  useEffect(() => {
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
  });

  useTicker(screen === "exercise" && session !== null && timerTicking(session, asks, now), tick);

  return createPortal(
    <div
      ref={rootRef}
      data-twa-workout
      className="fixed inset-0 z-[60] flex h-dvh justify-center bg-background sm:bg-scrim"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, "wo.dialog", { day: day.title })}
        tabIndex={-1}
        className="relative flex h-full w-full min-w-0 max-w-[480px] flex-col overflow-hidden bg-background text-foreground outline-none sm:shadow-lift"
      >
        {screen === "start" && <StartScreen lang={lang} day={day} onClose={onClose} onBegin={onBegin} />}

        {screen === "exercise" && session && (
          <ExerciseScreen
            lang={lang}
            day={day}
            asks={asks}
            session={session}
            now={now}
            primary={primaryFor(session, asks, now)}
            onPrimary={() => step({ type: "primary" })}
            onStep={step}
            onOpenSheet={openSheet}
          />
        )}

        {screen === "finish" && session && (
          <FinishScreen lang={lang} title={day.title} stats={finishStats(session, asks, now)} onClose={onClose} />
        )}

        {shownSheet === "leave" && (
          <LeaveSheet
            lang={lang}
            sheetRef={sheetRef}
            onKeepGoing={closeSheet}
            onLeave={() => {
              closeSheet();
              onClose();
            }}
          />
        )}
        {shownSheet === "hurt" && (
          <HurtSheet
            lang={lang}
            sheetRef={sheetRef}
            onSkip={() => {
              step({ type: "skip" });
              closeSheet();
            }}
            onBack={closeSheet}
          />
        )}
        {shownSheet === "list" && session && (
          <ListSheet
            lang={lang}
            day={day}
            session={session}
            sheetRef={sheetRef}
            onJump={(pos) => {
              step({ type: "jump", pos });
              closeSheet();
            }}
            onClose={closeSheet}
          />
        )}
      </div>
    </div>,
    document.body,
  );
}
