import { t, type Lang } from "@/lib/i18n";
import { dayAndMonth, monthGrid } from "@/lib/week";
import styles from "./month-grid.module.css";

/** One month: trained days are filled, days the program was only opened are outlined. */
export default function MonthGrid({
  lang,
  month,
  trained,
  opened,
  today,
}: {
  lang: Lang;
  /** "2026-12-01" */
  month: string;
  /** The client's own days. */
  trained: readonly string[];
  opened: readonly string[];
  today: string;
}) {
  const grid = monthGrid(lang, month, { trained, opened, today });
  return (
    <div className={styles.month} data-twa-month={month}>
      <div aria-hidden className={styles.letters}>
        {grid.letters.map((letter, i) => (
          <span key={i}>{letter}</span>
        ))}
      </div>
      <ol className={styles.days}>
        {grid.days.map((d, i) => (
          <li key={d.day} data-twa-state={d.state ?? undefined} data-twa-today={d.today || undefined} style={i === 0 ? { gridColumnStart: grid.blanks + 1 } : undefined}>
            <span aria-hidden>{d.date}</span>
            <span className="sr-only">
              {[dayAndMonth(lang, d.day), d.state && t(lang, `grid.${d.state}`), d.today && t(lang, "grid.today")].filter(Boolean).join(", ")}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
