/**
 * The ring timer of a timed row in workout mode: a 128 px ring button with
 * the side label and a hint to its right. It counts DOWN to the lower bound;
 * there lib/workout ticks one unit by itself ("extra": a big check and
 * "+0:05") and keeps going to the upper bound, where it stops by itself (a
 * tap in the extra time stops it). Then: more units left, armed for the next
 * side or set (one tap starts it); none left, the row is complete. Fixed
 * times have no extra time. Everything comes from timestamps (timerState), so
 * a hidden tab or a locked phone never drifts. The vibration on reaching the
 * target lives in the hook (it knows it happened just now).
 */
import { Check } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import type { ExerciseAsk, TimerState } from "@/lib/workout";
import { ringView } from "./workout-text";

const RADIUS = 74;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export default function RingTimer({
  lang,
  ask,
  state,
  unit,
  ticks,
  onPress,
}: {
  lang: Lang;
  ask: ExerciseAsk;
  state: TimerState;
  /** lib/workout timedUnit: the side and set the ring is on. */
  unit: { side: 0 | 1; set: number };
  /** The row's ticked units. */
  ticks: number;
  onPress: () => void;
}) {
  const view = ringView(lang, ask, state, unit, ticks);
  const fraction = Math.min(1, Math.max(0, state.fraction));
  const reached = state.phase === "extra" || state.phase === "done";

  return (
    <div className="flex items-center gap-4" data-twa-ring>
      <button
        type="button"
        onClick={onPress}
        aria-label={view.aria}
        className="relative size-32 flex-none rounded-full text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <svg aria-hidden width="128" height="128" viewBox="0 0 168 168" className="block">
          <circle cx="84" cy="84" r={RADIUS} fill="none" strokeWidth="11" style={{ stroke: "var(--border)" }} />
          {fraction > 0 && (
            <circle
              cx="84"
              cy="84"
              r={RADIUS}
              fill="none"
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
              transform="rotate(-90 84 84)"
              style={{ stroke: "var(--brand)" }}
              className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-300 motion-safe:ease-linear"
            />
          )}
        </svg>
        <span aria-hidden className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
          {view.clock === null ? (
            <Check strokeWidth={3} className="h-11 w-11 text-brand" />
          ) : (
            <span className="font-display text-[30px] font-extrabold leading-none tabular-nums">{view.clock}</span>
          )}
          <span className="px-3 text-center text-xs font-semibold leading-tight text-muted-foreground tabular-nums">
            {view.small}
          </span>
        </span>
      </button>
      <div className="flex min-w-0 flex-col gap-1.5">
        {view.side && <span className="text-[15px] font-bold text-foreground">{view.side}</span>}
        <span className="text-sm leading-[1.4] text-muted-foreground [overflow-wrap:anywhere]">{view.hint}</span>
      </div>
      {/* Said once when the target is reached (the ring's own name changes every second). */}
      <span role="status" aria-live="polite" className="sr-only">
        {reached ? view.hint : ""}
      </span>
    </div>
  );
}
