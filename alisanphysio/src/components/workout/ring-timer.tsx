"use client";

/**
 * The timed dose ("30-45 sec"): a 168 px ring that is ALSO the primary button
 * (same action and accessible name as the dock's primary). It counts DOWN to
 * the lower bound, then UP to the upper bound and stops there by itself
 * (lib/workout timerPhase). Everything is computed from timestamps, so a
 * hidden tab or a locked phone never drifts.
 *
 * Reaching the target (or the upper bound) while on screen fills the ring,
 * announces the state word (aria-live) and vibrates once per round. Mount it
 * keyed by the round (exercise, set, side) so "once" resets per round.
 */
import { useEffect, useRef } from "react";
import { t, type Lang } from "@/lib/i18n";
import {
  currentIndex,
  timerElapsed,
  timerPhase,
  type ExerciseAsk,
  type PrimaryKind,
  type WorkoutSession,
} from "@/lib/workout";

const RADIUS = 74;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** m:ss. Counting down rounds up (a timer never shows 0:00 before it is done). */
export function formatClock(ms: number, roundUp = false): string {
  const total = Math.max(0, roundUp ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export interface TimerView {
  fraction: number;
  /** The big m:ss. */
  clock: string;
  /** The small state word under it. */
  word: string;
  hint: string;
  /** The target (or the upper bound) is reached in this round. */
  reached: boolean;
}

/** What the ring shows for the exercise on screen (pure). */
export function timerView(
  lang: Lang,
  ask: ExerciseAsk,
  session: WorkoutSession,
  now: number,
  primary: PrimaryKind,
  primaryLabel: string,
): TimerView {
  const highMs = Math.max(ask.lowSec, ask.highSec) * 1000;
  if (session.status[currentIndex(session)] === "done") {
    return {
      fraction: 1,
      clock: formatClock(highMs),
      word: t(lang, "wo.timer.done"),
      hint: t(lang, "wo.timer.alreadyDone"),
      reached: false,
    };
  }
  const time = `${ask.amount ?? ""} ${t(lang, ask.unit === "min" ? "wo.unit.min" : "wo.unit.sec")}`.trim();
  const phase = timerPhase(ask.lowSec, ask.highSec, timerElapsed(session.timer, now), session.timer.since !== null);
  switch (phase.phase) {
    case "target":
      return {
        fraction: 1,
        clock: formatClock(phase.elapsedMs),
        word: t(lang, "wo.timer.target"),
        hint: t(lang, "wo.timer.keepGoing", { max: formatClock(highMs), action: primaryLabel }),
        reached: true,
      };
    case "max":
      return {
        fraction: 1,
        clock: formatClock(highMs),
        word: t(lang, "wo.timer.max"),
        hint:
          primary.kind === "other_side"
            ? t(lang, "wo.timer.upOther")
            : primary.kind === "done"
              ? t(lang, "wo.timer.upDone")
              : t(lang, "wo.timer.upTap", { action: primaryLabel }),
        reached: true,
      };
    default:
      return {
        fraction: phase.fraction,
        clock: formatClock(phase.remainingMs, true),
        word: t(
          lang,
          phase.phase === "running" ? "wo.timer.left" : phase.phase === "paused" ? "wo.timer.paused" : "wo.timer.tapToStart",
        ),
        hint: t(lang, ask.highSec > ask.lowSec ? "wo.timer.aim" : "wo.timer.holdFor", { time }),
        reached: false,
      };
  }
}

export default function RingTimer({
  view,
  label,
  onPress,
  sideLabel,
}: {
  view: TimerView;
  /** The primary's label: the ring's accessible name. */
  label: string;
  onPress: () => void;
  /** "First side" / "Other side" for a timed "each side", else null. */
  sideLabel: string | null;
}) {
  const { fraction, clock, word, hint, reached } = view;

  // Vibrate once when the target is reached while watching (not when the
  // screen opens on an already reached timer).
  const seen = useRef<boolean | null>(null);
  useEffect(() => {
    const before = seen.current;
    seen.current = reached;
    if (!reached || before !== false || document.visibilityState !== "visible") return;
    try {
      navigator.vibrate?.(200);
    } catch {
      /* no vibration on this device */
    }
  }, [reached]);

  return (
    <div className="flex items-center gap-[18px]">
      <button
        type="button"
        onClick={onPress}
        aria-label={label}
        className="relative size-[168px] flex-none rounded-full text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <svg aria-hidden width="168" height="168" viewBox="0 0 168 168" className="block">
          <circle cx="84" cy="84" r={RADIUS} fill="none" strokeWidth="10" style={{ stroke: "var(--border)" }} />
          {fraction > 0 && (
            <circle
              cx="84"
              cy="84"
              r={RADIUS}
              fill="none"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - Math.min(1, fraction))}
              transform="rotate(-90 84 84)"
              style={{ stroke: "var(--brand)" }}
              className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-300 motion-safe:ease-linear"
            />
          )}
        </svg>
        <span aria-hidden className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
          <span className="font-display text-[40px] font-extrabold leading-none tabular-nums">{clock}</span>
          <span className="px-4 text-center text-[13px] font-semibold leading-tight text-muted-foreground">{word}</span>
        </span>
      </button>
      <div className="flex min-w-0 flex-col gap-2">
        {sideLabel && (
          <span className="self-start rounded-full bg-brand-tint px-2.5 py-1 text-[13px] font-bold text-brand">{sideLabel}</span>
        )}
        <span className="text-[15px] leading-[1.45] text-foreground [overflow-wrap:anywhere]">{hint}</span>
      </div>
      {/* The state word for screen readers, said when the target or the upper bound is reached. */}
      <span role="status" aria-live="polite" className="sr-only">
        {reached ? word : ""}
      </span>
    </div>
  );
}
