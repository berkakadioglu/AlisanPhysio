"use client";

/** What Alişan sends a client so they can sign in: two messages after a new password, one later. */
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useI18n } from "@/app/i18n-provider";
import { useToast } from "@/app/toast";
import { SHEET_BUTTON_QUIET } from "@/components/sheet";
import { copyText } from "@/lib/copy-text";
import { accountMessage, linkMessage, reminderMessage, type SignInMessageInput } from "@/lib/sign-in-messages";

export type SignInClient = Pick<SignInMessageInput, "lang" | "fullName" | "username" | "email">;

function useCopy() {
  const { t } = useI18n();
  const toast = useToast();
  return async (text: string) => {
    const ok = await copyText(text);
    if (ok) toast(t("share.textCopied"));
    else toast.error(t("share.copyFailed"));
    return ok;
  };
}

/** Rendered after a tap, so in the browser only. */
export default function SignInMessages({ client, password, onDone }: { client: SignInClient; password: string; onDone: () => void }) {
  const { t } = useI18n();
  const input = { ...client, localOrigin: window.location.origin };
  return (
    <div data-twa-sign-in-messages>
      <p className="mb-4 text-[15px] leading-normal text-muted-foreground">{t("signin.explain")}</p>
      <Message title={t("signin.first")} text={linkMessage(input)} lang={client.lang} />
      <Message title={t("signin.second")} text={accountMessage({ ...input, password })} lang={client.lang} />
      <p className="mb-4 text-[15px] font-semibold text-foreground">{t("signin.shownOnce")}</p>
      <button type="button" onClick={onDone} className={SHEET_BUTTON_QUIET}>
        {t("signin.done")}
      </button>
    </div>
  );
}

function Message({ title, text, lang }: { title: string; text: string; lang: string }) {
  const { t } = useI18n();
  const copy = useCopy();
  const [copied, setCopied] = useState(false);
  return (
    <section className="mb-4 rounded-2xl bg-pill p-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-bold text-foreground">{title}</h3>
        <button
          type="button"
          onClick={async () => setCopied(await copy(text))}
          className="inline-flex min-h-11 flex-none items-center gap-1.5 rounded-xl bg-brand-solid px-4 text-sm font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          {copied ? t("share.copied") : t("share.copy")}
        </button>
      </div>
      <p lang={lang} className="whitespace-pre-line text-[15px] leading-relaxed text-foreground [overflow-wrap:anywhere]">
        {text}
      </p>
    </section>
  );
}

/** On the client page: link and username, without a password. */
export function CopySignInButton({ client }: { client: SignInClient }) {
  const { t } = useI18n();
  const copy = useCopy();
  return (
    <button
      type="button"
      onClick={() => copy(reminderMessage({ ...client, localOrigin: window.location.origin }))}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-4 text-sm font-medium text-muted-foreground shadow-sm transition hover:border-brand/40 hover:text-brand"
      data-twa-copy-sign-in
    >
      <Copy className="h-4 w-4" aria-hidden />
      {t("signin.copy")}
    </button>
  );
}
