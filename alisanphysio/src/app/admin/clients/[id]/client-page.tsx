"use client";

/**
 * A client's page: on the left the month Alişan chose, on the right the person.
 * Side by side from 1024 px; below, one column, and the account opens as a sheet
 * from the button at the top.
 */
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { DESK_SMALL } from "@/app/admin/desk-styles";
import LinkPulse from "@/components/client-home/link-pulse";
import Sheet from "@/components/sheet";
import { t, type Lang } from "@/lib/i18n";
import AccountList, { AccountSheets, type AccountOf, type AccountSheet } from "./client-account";
import ClientMonth, { type ClientMonthProps } from "./client-month";
import styles from "./client-page.module.css";

export default function ClientPage({
  lang,
  name,
  initials,
  line,
  account,
  month,
  manage,
  children,
}: {
  lang: Lang;
  name: string;
  initials: string;
  /** "Since November 2026", or the role of a staff account. */
  line: string;
  account: AccountOf;
  month: Omit<ClientMonthProps, "lang">;
  /** Open the details at once (from the shelf, for somebody without a name). */
  manage: boolean;
  /** Reviews and older notes: under the account. */
  children: ReactNode;
}) {
  const [sheet, setSheet] = useState<AccountSheet | "account" | null>(manage ? "details" : null);
  const close = () => setSheet(null);
  return (
    <main className={styles.page}>
      <div className={styles.who}>
        <Link href="/admin" className={`${DESK_SMALL} ${styles.back}`}>
          <LinkPulse>{t(lang, "account.back")}</LinkPulse>
        </Link>
        <div className={styles.id}>
          <span aria-hidden className={styles.avatar}>
            {initials}
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-[28px] font-extrabold leading-[1.1] tracking-[-0.015em] text-foreground [overflow-wrap:anywhere]">{name}</h1>
            <p className="mt-0.5 text-[15px] text-muted-foreground">{line}</p>
          </div>
        </div>
        <button type="button" aria-haspopup="dialog" onClick={() => setSheet("account")} className={`${DESK_SMALL} ${styles.openAccount}`} data-twa-open-account>
          {t(lang, "client.account")}
        </button>
      </div>

      <div className={styles.month}>
        <ClientMonth lang={lang} {...month} />
      </div>

      <aside className={styles.person}>
        <section aria-labelledby="sec-account" className={styles.account} data-twa-account>
          <h2 id="sec-account" className={`${styles.heading} px-3`}>
            {t(lang, "client.account")}
          </h2>
          <AccountList lang={lang} account={account} onSheet={setSheet} />
        </section>
        {children}
      </aside>

      {sheet === "account" && (
        <Sheet title={t(lang, "client.account")} below={<p className="mt-0.5 text-[15px] text-muted-foreground [overflow-wrap:anywhere]">{name}</p>} closeLabel={t(lang, "deck.close")} onClose={close}>
          <div className="-mx-3">
            <AccountList lang={lang} account={account} onSheet={setSheet} />
          </div>
        </Sheet>
      )}
      <AccountSheets sheet={sheet === "account" ? null : sheet} account={account} onClose={close} />
    </main>
  );
}
