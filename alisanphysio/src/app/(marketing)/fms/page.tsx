import type { Metadata } from "next";
import { getLang } from "@/lib/i18n-server";
import { fmsCopy } from "@/lib/fms-copy";
import { pageTitle } from "@/lib/marketing-content";
import FreeCallBooking from "@/components/free-call-booking";
import styles from "./fms.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return {
    title: pageTitle(fmsCopy(lang).book.pageTitle),
    description: fmsCopy(lang).book.intro,
    alternates: { canonical: "/fms" },
  };
}

/** The standalone free-call page (the link Alişan shares); the home page books the same way in #book. */
export default async function FmsPage() {
  const lang = await getLang();
  return (
    <main id="main-content" className={styles.page}>
      <div className={`twa-container ${styles.inner}`}>
        <FreeCallBooking lang={lang} variant="page" />
      </div>
    </main>
  );
}
