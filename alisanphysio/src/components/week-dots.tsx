/** Monday to Sunday: the days with a finished workout filled, today with a ring. */
import type { WeekDot } from "@/lib/week";

export default function WeekDots({ dots, label }: { dots: WeekDot[]; label: string }) {
  return (
    <span role="img" aria-label={label} className="flex flex-none gap-1" data-twa-week>
      {dots.map((dot) => (
        <span
          key={dot.day}
          aria-hidden
          data-twa-trained={dot.trained || undefined}
          className={`grid size-[21px] flex-none place-items-center rounded-full text-[11.5px] font-semibold leading-none ${
            dot.trained ? "bg-play-badge text-play-badge-fg" : "bg-pill text-muted-foreground"
          } ${dot.today ? "outline-2 outline-offset-[1.5px] outline-brand" : ""}`}
        >
          {dot.letter}
        </span>
      ))}
    </span>
  );
}
