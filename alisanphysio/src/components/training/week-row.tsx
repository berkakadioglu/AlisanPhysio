import { t, type Lang } from "@/lib/i18n";
import type { WeekDot } from "@/lib/week";
import styles from "./week-row.module.css";

/** Monday to Sunday across the page: trained days filled, today with a ring. */
export default function WeekRow({ dots, lang }: { dots: WeekDot[]; lang: Lang }) {
  return (
    <ol className={styles.week} data-twa-week-row>
      {dots.map((dot) => (
        <li key={dot.day} data-twa-trained={dot.trained || undefined} data-twa-today={dot.today || undefined}>
          <span aria-hidden>{dot.letter}</span>
          <span className="sr-only">{[dot.name, dot.trained && t(lang, "grid.trained"), dot.today && t(lang, "grid.today")].filter(Boolean).join(", ")}</span>
        </li>
      ))}
    </ol>
  );
}
