"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/app/i18n-provider";
import { createClientAccount } from "@/app/admin/actions";
import LanguageSelect from "@/app/admin/language-select";
import Sheet, { SHEET_BUTTON_MAIN } from "@/components/sheet";
import type { Lang } from "@/lib/i18n";
import { freeUsername } from "@/lib/username";
import { ACCOUNT_INPUT, AccountError, AccountField, PasswordField, UsernameField } from "./account-fields";
import SignInMessages, { type SignInClient } from "./sign-in-messages";

/** Name, email, username, password; then the two messages to send. */
export default function NewClientModal({
  defaultLang,
  usernames,
  onCreated,
  onClose,
}: {
  defaultLang: Lang;
  /** False until migration 0024 has run: clients sign in with their email. */
  usernames: boolean;
  onCreated: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [byHand, setByHand] = useState(false);
  const [password, setPassword] = useState("");
  const [language, setLanguage] = useState<Lang>(defaultLang);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<SignInClient | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    const res = await createClientAccount({ fullName, email, password, language, username: usernames ? username : undefined }).catch(
      () => ({ ok: false as const, error: t("account.failed") }),
    );
    setPending(false);
    if (!res.ok) return setError(res.error);
    setCreated({ lang: language, fullName, username: res.username, email: email.trim().toLowerCase() });
    onCreated();
    router.refresh();
  }

  return (
    <Sheet title={created ? t("signin.createdTitle", { name: fullName.trim() }) : t("newClient.heading")} closeLabel={t("share.close")} onClose={onClose} keepOpen>
      {created ? (
        <SignInMessages client={created} password={password.trim()} onDone={onClose} />
      ) : (
        <form onSubmit={onSubmit} autoComplete="off" className="space-y-4">
          <AccountField label={t("newClient.fullName")}>
            {(id) => (
              <input
                id={id}
                type="text"
                required
                autoComplete="off"
                name="client-full-name"
                value={fullName}
                onChange={(event) => {
                  setFullName(event.target.value);
                  if (!byHand) setUsername(event.target.value.trim() ? freeUsername(event.target.value, () => false) : "");
                }}
                className={ACCOUNT_INPUT}
                placeholder="Deniz Aydın"
              />
            )}
          </AccountField>
          <AccountField label={t("newClient.email")} hint={t("newClient.emailHint")}>
            {(id) => (
              <input
                id={id}
                type="email"
                required
                autoComplete="off"
                name="client-username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={ACCOUNT_INPUT}
                placeholder="deniz@example.com"
              />
            )}
          </AccountField>
          {usernames && (
            <UsernameField
              value={username}
              suggested={!byHand}
              onChange={(value, typed) => {
                setUsername(value);
                if (typed) setByHand(value !== "");
              }}
            />
          )}
          <PasswordField label={t("newClient.initialPassword")} value={password} onChange={setPassword} />
          <AccountField label={t("lang.label")}>{() => <LanguageSelect value={language} onChange={setLanguage} />}</AccountField>
          {error && <AccountError>{error}</AccountError>}
          <button type="submit" disabled={pending} className={`${SHEET_BUTTON_MAIN} disabled:opacity-60`}>
            {pending ? t("newClient.creating") : t("newClient.create")}
          </button>
        </form>
      )}
    </Sheet>
  );
}
