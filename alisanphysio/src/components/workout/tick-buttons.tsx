/**
 * The tick buttons of an open row: checkboxes as toggle buttons (aria-pressed,
 * a STABLE accessible name = the unpressed label). 52 px high, a 22 px
 * leading circle. Ticked: a filled accent circle with a check on the tinted
 * wash. The next one to tick: a 2 px accent border. Later ones: muted but
 * tappable. Never the solid CTA colour (that is Start and Next exercise).
 * Box k of the row is lib/workout's tick{position, box: k}; the double tap
 * guard lives in the hook.
 */
import { Check } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import type { ExerciseAsk } from "@/lib/workout";
import { tickGroups } from "./workout-text";

const BUTTON =
  "flex min-h-[52px] min-w-0 items-center gap-2.5 rounded-[14px] border px-3.5 text-left text-[15px] font-bold leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const TICKED = "border-brand-tint bg-brand-tint text-foreground";
const NEXT = "border-brand text-foreground ring-1 ring-inset ring-brand";
const LATER = "border-border text-muted-foreground";

/** grid-template-columns for 1..3 columns (static class names for Tailwind). */
const COLUMNS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3" };

export default function TickButtons({
  lang,
  ask,
  count,
  oneExerciseDay = false,
  onTick,
}: {
  lang: Lang;
  ask: ExerciseAsk;
  /** Ticked units of the row (a one-exercise day: 1 when done today, else 0). */
  count: number;
  /** One "Mark as done today" button for a day with one exercise. */
  oneExerciseDay?: boolean;
  onTick: (box: number) => void;
}) {
  const groups = tickGroups(lang, ask, oneExerciseDay);
  return (
    <div className="flex flex-col gap-2.5" data-twa-ticks>
      {groups.map((group, g) => (
        <div key={g} className="flex flex-col gap-1.5">
          {group.caption && <p className="text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">{group.caption}</p>}
          <div className={`grid gap-2 ${COLUMNS[group.columns] ?? "grid-cols-3"}`}>
            {group.boxes.map(({ box, label, pressedLabel, aria }) => {
              const on = box < count;
              const next = box === count;
              return (
                <button
                  key={box}
                  type="button"
                  aria-pressed={on}
                  aria-label={aria}
                  onClick={() => onTick(box)}
                  className={`${BUTTON} ${on ? TICKED : next ? NEXT : LATER}`}
                >
                  <span
                    aria-hidden
                    className={`flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full ${
                      on ? "bg-brand text-background" : next ? "border-2 border-brand" : "border-2 border-border"
                    }`}
                  >
                    {on && <Check strokeWidth={3.4} className="h-3.5 w-3.5" />}
                  </span>
                  <span className="min-w-0 break-words [overflow-wrap:anywhere]">{on ? pressedLabel : label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
