"use client";

/** The person: address, signing in, nutrition, the app as they see it, their details. The same list on the page and in the phone's sheet. */
import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Check, ChevronRight, Copy, Loader2 } from "lucide-react";
import { setNutritionEnabled } from "@/app/admin/nutrition-toggle-action";
import { useReminder, type SignInClient } from "@/app/admin/sign-in-messages";
import LinkPulse from "@/components/client-home/link-pulse";
import { t, type Lang } from "@/lib/i18n";
import type { Role } from "@/lib/types";
import DetailsSheet from "./details-sheet";
import NotificationSheet from "./notification-sheet";
import ResetPasswordSheet from "./reset-password-sheet";
import styles from "./client-page.module.css";

export interface AccountOf {
  id: string;
  /** The full name, or the email of somebody without one. */
  name: string;
  firstName: string;
  signIn: SignInClient;
  nutrition: boolean;
  height: number | null;
  role: Role;
  /** Who looks at it: only an admin changes a role or deletes, nobody their own. */
  isAdmin: boolean;
  isSelf: boolean;
}

export type AccountSheet = "reset" | "notify" | "details";

const COPIED_MS = 2400;

export default function AccountList({ lang, account, onSheet }: { lang: Lang; account: AccountOf; onSheet: (sheet: AccountSheet) => void }) {
  const { id, firstName, signIn } = account;
  const [copied, setCopied] = useState(false);
  const copyReminder = useReminder(signIn);
  const arrow = <ChevronRight aria-hidden className={styles.arrow} />;
  return (
    <>
      <div className="px-3 pb-2.5">
        {signIn.username && (
          <p className="font-semibold text-brand [overflow-wrap:anywhere]" data-twa-username>
            trainwithalisan.com/{signIn.username}
          </p>
        )}
        <p className="text-[15px] text-muted-foreground [overflow-wrap:anywhere]">{signIn.email}</p>
      </div>
      <ul className={styles.items}>
        {account.role === "client" && (
          <li>
            <button
              type="button"
              onClick={async () => {
                if (!(await copyReminder())) return;
                setCopied(true);
                window.setTimeout(() => setCopied(false), COPIED_MS);
              }}
              className={styles.item}
              data-twa-copy-sign-in
            >
              <Words label={t(lang, "signin.copy")} />
              {copied ? <Check aria-hidden className={styles.arrow} /> : <Copy aria-hidden className={styles.arrow} />}
            </button>
          </li>
        )}
        <li>
          <button type="button" aria-haspopup="dialog" onClick={() => onSheet("reset")} className={styles.item}>
            <Words label={t(lang, "admin.resetPassword")} />
            {arrow}
          </button>
        </li>
        <li>
          <button type="button" aria-haspopup="dialog" onClick={() => onSheet("notify")} className={styles.item}>
            <Words label={t(lang, "manage.sendNotification")} />
            {arrow}
          </button>
        </li>
        <li>
          <NutritionSwitch lang={lang} clientId={id} on={account.nutrition} firstName={firstName} />
        </li>
        <li>
          <Link href={`/admin/clients/${id}/nutrition`} className={styles.item}>
            <LinkPulse className="flex-1">{t(lang, "nutri.managePlan")}</LinkPulse>
            {arrow}
          </Link>
        </li>
        <li>
          <Link href={`/admin/clients/${id}/view`} className={styles.item}>
            <LinkPulse className="min-w-0 flex-1">
              <Words label={t(lang, "client.home")} sub={t(lang, "client.homeSub", { name: firstName })} />
            </LinkPulse>
            {arrow}
          </Link>
        </li>
        <li>
          <button type="button" aria-haspopup="dialog" onClick={() => onSheet("details")} className={styles.item} data-twa-details>
            <Words label={t(lang, "client.details")} sub={t(lang, "client.detailsSub")} />
            {arrow}
          </button>
        </li>
      </ul>
    </>
  );
}

function Words({ label, sub }: { label: string; sub?: ReactNode }) {
  return (
    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
      {label}
      {sub && <small className="mt-px block text-[14px] font-normal text-muted-foreground">{sub}</small>}
    </span>
  );
}

function NutritionSwitch({ lang, clientId, on, firstName }: { lang: Lang; clientId: string; on: boolean; firstName: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const toggle = () =>
    start(async () => {
      setFailed(false);
      if (await setNutritionEnabled(clientId, !on).catch(() => false)) router.refresh();
      else setFailed(true);
    });
  return (
    <>
      <button type="button" role="switch" aria-checked={on} disabled={busy} onClick={toggle} className={styles.item} data-twa-nutrition>
        <Words label={t(lang, "client.nutrition")} sub={t(lang, on ? "client.nutriOn" : "client.nutriOff", { name: firstName })} />
        <span aria-hidden className={styles.switch}>
          <span>{busy && <Loader2 className="size-3.5 animate-spin" />}</span>
        </span>
      </button>
      {failed && (
        <p role="alert" className="px-3 pb-2 text-sm text-danger">
          {t(lang, "nutrition.error")}
        </p>
      )}
    </>
  );
}

/** What the list opens. The address may have asked for one (`?manage=1`): closing it takes that away. */
export function AccountSheets({ sheet, account, onClose }: { sheet: AccountSheet | null; account: AccountOf; onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const { id, name, signIn } = account;
  if (sheet === "reset") return <ResetPasswordSheet clientId={id} client={signIn} onClose={onClose} />;
  if (sheet === "notify") return <NotificationSheet userId={id} userName={name} onClose={onClose} />;
  if (sheet !== "details") return null;
  return (
    <DetailsSheet
      account={account}
      onClose={() => {
        onClose();
        if (window.location.search) router.replace(pathname);
      }}
    />
  );
}
