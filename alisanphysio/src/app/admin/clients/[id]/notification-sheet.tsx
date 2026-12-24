"use client";

/** A message for the client: it stands in their chat with Alişan, and in their bell. */
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/app/i18n-provider";
import { ACCOUNT_INPUT, AccountError, AccountField } from "@/app/admin/account-fields";
import { sendNotification } from "@/app/admin/actions";
import { useToast } from "@/app/toast";
import Sheet, { SHEET_BUTTON_MAIN } from "@/components/sheet";

export default function NotificationSheet({ userId, userName, onClose }: { userId: string; userName: string; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    const res = await sendNotification({ userId, title, body }).catch(() => ({ ok: false as const, error: t("account.failed") }));
    if (res.ok) {
      toast(t("toast.notificationSent"));
      router.refresh();
      onClose();
    } else {
      setError(res.error);
      setPending(false);
    }
  }

  return (
    <Sheet title={t("send.heading")} below={<p className="mt-0.5 text-[15px] text-muted-foreground">{t("send.subtitle", { name: userName })}</p>} closeLabel={t("share.close")} onClose={onClose} keepOpen>
      <form onSubmit={submit} className="space-y-4">
        <AccountField label={t("send.titleLabel")}>
          {(id) => <input id={id} type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className={ACCOUNT_INPUT} />}
        </AccountField>
        <AccountField label={t("send.bodyLabel")}>
          {(id) => (
            <textarea id={id} rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("send.bodyPlaceholder")} className={`${ACCOUNT_INPUT} resize-y`} />
          )}
        </AccountField>
        {error && <AccountError>{error}</AccountError>}
        <button type="submit" disabled={pending} className={`${SHEET_BUTTON_MAIN} disabled:opacity-60`}>
          {pending ? t("send.sending") : t("send.submit")}
        </button>
      </form>
    </Sheet>
  );
}
