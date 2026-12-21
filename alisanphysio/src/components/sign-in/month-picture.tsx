import BrandMark from "@/components/brand-mark";
import { BRAND } from "@/lib/brand";
import type { PictureWords } from "@/lib/share-picture";
import styles from "./sign-in.module.css";

/** The picture of the link's preview, as the top of the sign-in screen. */
export default function MonthPicture({ words }: { words: PictureWords }) {
  return (
    <div className={styles.picture} data-twa-month-picture>
      {words.number && (
        <span className={styles.number} aria-hidden>
          {words.number}
        </span>
      )}
      <p className={styles.brand}>
        <BrandMark size={28} />
        {BRAND.name}
      </p>
      <p className={styles.words}>
        {words.lines.map((line, index) => (
          <span key={line} className="block">
            {line}
            {index < words.lines.length - 1 && " "}
          </span>
        ))}
      </p>
    </div>
  );
}
