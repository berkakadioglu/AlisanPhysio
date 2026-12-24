/** The khaki strip under the header for staff: what waits today, each number on its way to its page. */
import Link from "next/link";
import type { Lang } from "@/lib/i18n";
import { MARKETING, marketingTemplate, marketingText } from "@/lib/marketing-content";
import { waitingItems, type StaffWaiting } from "@/lib/site-staff";
import styles from "./staff-strip.module.css";

export function hiStaff(lang: Lang, name: string | null): string {
  const { hi, hiNobody } = MARKETING.staff;
  return name ? marketingTemplate(marketingText(lang, hi), { name }) : marketingText(lang, hiNobody);
}

export default function StaffStrip({ lang, name, waiting }: { lang: Lang; name: string | null; waiting: StaffWaiting | null }) {
  const copy = MARKETING.staff;
  const items = waitingItems(lang, waiting);
  return (
    <div className={styles.strip} data-twa-staff-strip>
      <div className={styles.in}>
        <p className={styles.words}>
          <b>{hiStaff(lang, name)}</b>
          {/* Not counted this time: then nothing is said about it. */}
          {waiting && <span>{marketingText(lang, items.length > 0 ? copy.waits : copy.nothing)}</span>}
        </p>
        {items.length > 0 && (
          <ul className={styles.items}>
            {items.map((item) => (
              <li key={item.href}>
                <Link href={item.href}>
                  <b>{item.n}</b> <span>{item.words}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link href="/admin" className={styles.open}>
          {marketingText(lang, copy.open)}
        </Link>
      </div>
    </div>
  );
}
