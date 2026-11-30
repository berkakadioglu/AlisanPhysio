/**
 * Workout mode, a collapsed row: the 44 px circle where the chevron is (its
 * own button, a sibling of the row's head button). Empty ring: a tap marks
 * the whole exercise done (all its units) without opening the row; filled
 * accent circle with a check: a tap clears that exercise's ticks. A partly
 * ticked row shows the empty ring (its "1 of 3 done" line stays). A toggle
 * button with a STABLE accessible name ("Mark <name> as done") and
 * aria-pressed, like the tick buttons. The double tap guard is the hook's.
 * The -mr-2 lines the 28 px circle (not its 44 px target) up with the row's
 * right edge. No hooks: server and client.
 */
import { Check } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

export default function QuickTick({
  lang,
  name,
  done,
  onPress,
}: {
  lang: Lang;
  name: string;
  /** Every unit of the row is ticked. */
  done: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={done}
      aria-label={t(lang, "wo.quick.mark", { name })}
      onClick={onPress}
      className={`-mr-2 flex h-11 w-11 flex-none items-center justify-center rounded-full ${FOCUS}`}
      data-twa-quick-tick
    >
      <span
        aria-hidden
        className={`flex h-7 w-7 items-center justify-center rounded-full ${
          done ? "bg-brand text-background" : "border-2 border-muted-foreground"
        }`}
      >
        {done && <Check strokeWidth={3.2} className="h-4 w-4" />}
      </span>
    </button>
  );
}
