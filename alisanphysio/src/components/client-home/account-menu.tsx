"use client";

/** Behind the client's initials: language, appearance, password, signing out; for staff the way back. */
import { useId, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, LogOut } from "lucide-react";
import { changeOwnPassword } from "@/app/dashboard/actions";
import { useToast } from "@/app/toast";
import { AppearanceRow, LanguageRow, MENU_ROW, MENU_TAP } from "@/components/menu-rows";
import Sheet, { SHEET_BUTTON_MAIN } from "@/components/sheet";
import SignOutForm from "@/components/workout/sign-out-form";
import { t, type Lang } from "@/lib/i18n";
import type { ProgramPage } from "@/lib/program-home-data";
import LinkPulse from "./link-pulse";

export default function AccountMenu({
  lang,
  client,
  forget,
  credit,
  onClose,
}: {
  lang: Lang;
  client: ProgramPage["client"];
  /** The programs whose workouts leave the phone with the client. */
  forget: readonly string[];
  credit?: ReactNode;
  onClose: () => void;
}) {
  const [password, setPassword] = useState(false);
  const close = t(lang, "deck.close");

  if (password) {
    return (
      <Sheet key="password" title={t(lang, "account.password")} closeLabel={close} onClose={onClose}>
        <PasswordForm lang={lang} onDone={() => setPassword(false)} />
      </Sheet>
    );
  }

  return (
    <Sheet
      key="menu"
      title={
        <>
          {client.name}
          {client.since && (
            <span className="mt-0.5 block font-sans text-[15px] font-normal tracking-normal text-muted-foreground">
              {t(lang, "account.since", { month: client.since })}
            </span>
          )}
        </>
      }
      lead={
        <span
          aria-hidden
          className="grid size-[60px] flex-none place-items-center rounded-full bg-pill font-display text-[24px] font-extrabold leading-none text-foreground"
        >
          {client.initials}
        </span>
      }
      closeLabel={close}
      onClose={onClose}
    >
      <div data-twa-account>
        <LanguageRow lang={lang} />
        <AppearanceRow lang={lang} />
        <button type="button" onClick={() => setPassword(true)} className={`${MENU_ROW} ${MENU_TAP}`}>
          <span className="flex-1">{t(lang, "account.password")}</span>
          <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
        </button>
        {client.staff && (
          <Link href="/admin" className={`${MENU_ROW} ${MENU_TAP}`}>
            <LinkPulse className="flex flex-1 items-center">
              <span className="flex-1">{t(lang, "account.admin")}</span>
              <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
            </LinkPulse>
          </Link>
        )}
        <SignOutForm lang={lang} client={client.staff ? null : client.id} forget={forget} buttonClassName={`${MENU_ROW} ${MENU_TAP}`}>
          <span className="flex-1">{t(lang, "common.signOut")}</span>
          <LogOut aria-hidden className="size-5 text-muted-foreground" />
        </SignOutForm>
        {credit != null && <p className="border-t border-border pt-4 text-center text-xs text-muted-foreground">{credit}</p>}
      </div>
    </Sheet>
  );
}

function PasswordForm({ lang, onDone }: { lang: Lang; onDone: () => void }) {
  const toast = useToast();
  const id = useId();
  const [value, setValue] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (value.length < 8) {
          setError(t(lang, "err.passwordShort"));
          return;
        }
        setError(null);
        start(async () => {
          const result = await changeOwnPassword({ password: value }).catch(() => ({ ok: false as const, error: t(lang, "account.failed") }));
          if (!result.ok) {
            setError(result.error);
            return;
          }
          toast(t(lang, "account.passwordSaved"));
          onDone();
        });
      }}
    >
      <label htmlFor={id} className="block text-[15px] font-semibold text-foreground">
        {t(lang, "account.newPassword")}
      </label>
      <div className="mt-1.5 flex h-[54px] items-center rounded-[14px] bg-pill pl-4 pr-1.5 focus-within:outline-2 focus-within:outline-brand">
        <input
          id={id}
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-describedby={`${id}-hint`}
          aria-invalid={error !== null || undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-foreground outline-none"
        />
        <button type="button" onClick={() => setShown((v) => !v)} className={`min-h-11 rounded-[11px] px-3 font-semibold text-brand ${MENU_TAP}`}>
          {t(lang, shown ? "account.hide" : "account.show")}
        </button>
      </div>
      <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted-foreground">
        {t(lang, "account.passwordHint")}
      </p>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-danger-tint px-4 py-3 text-[15px] text-danger">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending} className={`${SHEET_BUTTON_MAIN} mt-4 disabled:opacity-60`}>
        {pending ? t(lang, "common.saving") : t(lang, "account.savePassword")}
      </button>
      <button
        type="button"
        onClick={onDone}
        className={`mt-1 flex min-h-11 w-full items-center justify-center gap-1 text-[15px] font-semibold text-brand ${MENU_TAP}`}
      >
        <ChevronLeft aria-hidden className="size-[18px]" />
        {t(lang, "account.back")}
      </button>
    </form>
  );
}
