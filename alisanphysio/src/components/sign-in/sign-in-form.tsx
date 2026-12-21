"use client";

/**
 * The sign-in form. Works before (and without) the page's script: it is a
 * plain form on a server action. With it, a wrong password stays in the field
 * to be corrected.
 */
import { startTransition, useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { signIn, type SignInState } from "@/app/login/actions";
import Sheet, { SHEET_BUTTON_MAIN, SHEET_BUTTON_QUIET } from "@/components/sheet";
import { coachWhatsAppUrl } from "@/lib/brand";
import { t, type Lang } from "@/lib/i18n";
import styles from "./sign-in.module.css";

export default function SignInForm({
  lang,
  username = null,
  next = null,
}: {
  lang: Lang;
  /** From the address; null on /login, where a username or an email is typed. */
  username?: string | null;
  /** The page to open afterwards. */
  next?: string | null;
}) {
  const [state, submit, pending] = useActionState<SignInState, FormData>(signIn, null);
  const [typed, setTyped] = useState(username === null);
  const [shown, setShown] = useState(true);
  // The answer whose words are gone because something was typed since.
  const [read, setRead] = useState<SignInState>(null);
  const [forgot, setForgot] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const id = useId();

  const failed = state && state !== read && !pending ? state.failed : null;
  const error =
    failed === null
      ? null
      : t(lang, failed === "wrong" ? (typed ? "login.wrongEither" : "login.wrong") : failed === "wait" ? "login.wait" : "login.down");

  useEffect(() => {
    if (state) passwordRef.current?.focus();
  }, [state]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    // The fields keep their own values: what was typed before this script
    // arrived counts too.
    if (!nameRef.current?.value.trim()) return nameRef.current?.focus();
    if (!passwordRef.current?.value.trim()) return passwordRef.current?.focus();
    const data = new FormData(event.currentTarget);
    startTransition(() => submit(data));
  }

  return (
    <>
      <form action={submit} onSubmit={onSubmit} noValidate className="flex flex-col" data-twa-sign-in>
        {/* Someone else's address is not where a different name wants to go. */}
        {next && (username === null || !typed) && <input type="hidden" name="next" value={next} />}

        <label htmlFor={`${id}-name`} className={styles.label}>
          {t(lang, typed && username === null ? "login.usernameOrEmail" : "login.username")}
        </label>
        <div className={styles.field}>
          <input
            ref={nameRef}
            id={`${id}-name`}
            name="identifier"
            type="text"
            inputMode={typed ? "email" : undefined}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            readOnly={!typed}
            defaultValue={username ?? ""}
            onInput={() => setRead(state)}
          />
          {!typed && (
            <button
              type="button"
              onClick={() => {
                setTyped(true);
                setRead(state);
                if (!nameRef.current) return;
                nameRef.current.value = "";
                nameRef.current.focus();
              }}
            >
              {t(lang, "login.notYou")}
            </button>
          )}
        </div>

        <label htmlFor={`${id}-password`} className={styles.label}>
          {t(lang, username === null ? "login.password" : "login.passwordFrom")}
        </label>
        <div className={`${styles.field} ${failed ? styles.shake : ""}`} data-wrong={failed === "wrong"}>
          <input
            ref={passwordRef}
            id={`${id}-password`}
            name="password"
            // Dots while it is being checked: that is when browsers offer to keep it.
            type={shown && !pending ? "text" : "password"}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-invalid={failed === "wrong" || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onInput={() => setRead(state)}
          />
          <button type="button" aria-pressed={!shown} onClick={() => setShown(!shown)}>
            {t(lang, shown ? "account.hide" : "account.show")}
          </button>
        </div>
        <p id={`${id}-error`} role="alert" className={error ? styles.error : undefined}>
          {error}
        </p>

        <button type="submit" aria-disabled={pending} className={`${SHEET_BUTTON_MAIN} mt-0.5`}>
          {t(lang, pending ? "login.opening" : username === null ? "login.submit" : "login.open")}
        </button>
        <button type="button" className={styles.quiet} onClick={() => setForgot(true)}>
          {t(lang, "login.forgot")}
        </button>
      </form>
      {forgot && <ForgotSheet lang={lang} onClose={() => setForgot(false)} />}
    </>
  );
}

function ForgotSheet({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const whatsApp = coachWhatsAppUrl(t(lang, "login.askText"));
  return (
    <Sheet title={t(lang, "login.forgotTitle")} closeLabel={t(lang, "deck.close")} onClose={onClose}>
      <p className="mb-4 text-[17px] leading-normal text-foreground">{t(lang, "login.forgotText")}</p>
      {whatsApp && (
        <a href={whatsApp} target="_blank" rel="noopener noreferrer" className={`${SHEET_BUTTON_MAIN} mb-2.5`}>
          {t(lang, "login.ask")}
        </a>
      )}
      <button type="button" onClick={onClose} className={whatsApp ? SHEET_BUTTON_QUIET : SHEET_BUTTON_MAIN}>
        {t(lang, "login.tryAgain")}
      </button>
    </Sheet>
  );
}
