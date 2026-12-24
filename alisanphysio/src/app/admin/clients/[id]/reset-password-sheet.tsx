"use client";

import { useState, type FormEvent } from "react";
import { useI18n } from "@/app/i18n-provider";
import { AccountError, PasswordField } from "@/app/admin/account-fields";
import { resetClientPassword } from "@/app/admin/actions";
import SignInMessages, { type SignInClient } from "@/app/admin/sign-in-messages";
import Sheet, { SHEET_BUTTON_MAIN } from "@/components/sheet";

/** A ready password, then the two messages to send. */
export default function ResetPasswordSheet({ clientId, client, onClose }: { clientId: string; client: SignInClient; onClose: () => void }) {
  const { t } = useI18n();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    const res = await resetClientPassword({ clientId, password }).catch(() => ({ ok: false as const, error: t("account.failed") }));
    setPending(false);
    if (res.ok) setDone(true);
    else setError(res.error);
  }

  return (
    <Sheet title={done ? t("signin.resetTitle") : t("reset.heading")} closeLabel={t("share.close")} onClose={onClose} keepOpen>
      {done ? (
        <SignInMessages client={client} password={password.trim()} onDone={onClose} />
      ) : (
        <form onSubmit={submit} autoComplete="off" className="space-y-4">
          <p className="text-[15px] leading-normal text-muted-foreground">{t("reset.subtitle")}</p>
          <PasswordField label={t("reset.newPassword")} value={password} onChange={setPassword} />
          {error && <AccountError>{error}</AccountError>}
          <button type="submit" disabled={pending} className={`${SHEET_BUTTON_MAIN} disabled:opacity-60`}>
            {pending ? t("reset.updating") : t("reset.update")}
          </button>
        </form>
      )}
    </Sheet>
  );
}
