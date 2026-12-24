"use client";

/** Name, email, username, language, height and role; deleting the client stands at the bottom, behind a tick. */
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/app/i18n-provider";
import { ACCOUNT_INPUT, AccountError, AccountField, UsernameField } from "@/app/admin/account-fields";
import { assignRole, deleteClient, updateClient } from "@/app/admin/actions";
import LanguageSelect from "@/app/admin/language-select";
import RoleSelect from "@/app/admin/role-select";
import { useToast } from "@/app/toast";
import Sheet, { SHEET_BUTTON_MAIN } from "@/components/sheet";
import type { Lang } from "@/lib/i18n";
import type { Role } from "@/lib/types";
import type { AccountOf } from "./client-account";

const DANGER = "inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-[15px] font-bold transition";

export default function DetailsSheet({ account, onClose }: { account: AccountOf; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  /** `username` is null for a staff account, or before migration 0024. */
  const before = account.signIn;
  const [name, setName] = useState(before.fullName ?? "");
  const [email, setEmail] = useState(before.email);
  const [username, setUsername] = useState(before.username ?? "");
  const [language, setLanguage] = useState<Lang>(before.lang);
  const [height, setHeight] = useState(account.height === null ? "" : String(account.height));
  const [role, setRole] = useState<Role>(account.role);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const [confirming, setConfirming] = useState(false);
  const [ack, setAck] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const res = await updateClient({
      clientId: account.id,
      fullName: name,
      email,
      language,
      height,
      ...(before.username !== null && username !== before.username && { username }),
    });
    if (!res.ok) {
      setError(res.error);
      setPending(false);
      return;
    }
    // Role changes go through the admin-only action (separate from staff fields).
    if (account.isAdmin && !account.isSelf && role !== account.role) {
      const roleRes = await assignRole({ userId: account.id, role });
      if (!roleRes.ok) {
        setError(roleRes.error);
        setPending(false);
        return;
      }
    }
    toast(t("toast.clientUpdated"));
    router.refresh();
    onClose();
  }

  async function doDelete() {
    setDeleteError(null);
    setDeleting(true);
    const res = await deleteClient({ clientId: account.id });
    if (res.ok) {
      toast(t("toast.clientDeleted"));
      router.push("/admin");
      router.refresh();
    } else {
      setDeleteError(res.error);
      setDeleting(false);
    }
  }

  return (
    <Sheet title={t("client.details")} below={<p className="mt-0.5 text-[15px] text-muted-foreground">{t("manage.subtitle")}</p>} closeLabel={t("share.close")} onClose={onClose} keepOpen>
      <form onSubmit={submit} autoComplete="off" className="space-y-4">
        <AccountField label={t("manage.fullName")}>
          {(id) => <input id={id} type="text" autoComplete="off" name="client-name" value={name} onChange={(e) => setName(e.target.value)} className={ACCOUNT_INPUT} placeholder="Deniz Aydın" />}
        </AccountField>
        <AccountField label={t("manage.email")} hint={t("manage.emailHint")}>
          {(id) => <input id={id} type="email" autoComplete="off" name="client-email" value={email} onChange={(e) => setEmail(e.target.value)} className={ACCOUNT_INPUT} placeholder="name@trainwithalisan.local" />}
        </AccountField>
        {before.username !== null && (
          <UsernameField value={username} onChange={setUsername} clientId={account.id} warning={username !== before.username ? t("manage.usernameWarning") : undefined} />
        )}
        <AccountField label={t("profile.height")} hint={t("profile.heightHint")}>
          {(id) => (
            <input id={id} type="number" inputMode="decimal" step="0.1" min="50" max="260" name="client-height" value={height} onChange={(e) => setHeight(e.target.value)} className={`${ACCOUNT_INPUT} max-w-40`} placeholder="170" />
          )}
        </AccountField>
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-foreground">{t("lang.label")}</p>
          <LanguageSelect value={language} onChange={setLanguage} />
        </div>
        {account.isAdmin && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-foreground">{t("manage.role")}</p>
            <RoleSelect value={role} onChange={setRole} disabled={account.isSelf} />
            {account.isSelf && <p className="text-[13px] text-muted-foreground">{t("err.cantChangeOwnRole")}</p>}
          </div>
        )}
        {error && <AccountError>{error}</AccountError>}
        <button type="submit" disabled={pending} className={`${SHEET_BUTTON_MAIN} disabled:opacity-60`}>
          {pending ? t("common.saving") : t("manage.save")}
        </button>
      </form>

      {/* Admins only; the action asks for that too. */}
      {account.isAdmin && (
        <div className="mt-6 border-t border-border pt-5">
          {!confirming ? (
            <button type="button" onClick={() => setConfirming(true)} className={`${DANGER} border border-danger-border text-danger hover:bg-danger-tint`} data-twa-delete-client>
              {t("manage.deleteClient")}
            </button>
          ) : (
            <div className="rounded-2xl border border-danger-border bg-danger-tint p-4 text-danger">
              <p className="font-display text-base font-extrabold">{t("manage.deleteHeading")}</p>
              <p className="mt-1.5 text-[15px]">{t("manage.deleteWarning")}</p>
              <label className="mt-2 flex min-h-11 items-center gap-2.5 text-[15px]">
                <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="size-5 flex-none accent-[var(--danger-solid)]" />
                <span>{t("manage.deleteConfirmCheck")}</span>
              </label>
              {deleteError && (
                <p role="alert" className="mt-2 text-[15px] font-semibold">
                  {deleteError}
                </p>
              )}
              <div className="mt-3 flex flex-wrap justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(false);
                    setAck(false);
                    setDeleteError(null);
                  }}
                  className={`${DANGER} hover:bg-danger-tint-hover`}
                >
                  {t("common.cancel")}
                </button>
                <button type="button" onClick={doDelete} disabled={!ack || deleting} className={`${DANGER} bg-danger-solid text-white hover:bg-danger-solid-hover disabled:opacity-50`}>
                  {deleting ? t("manage.deleting") : t("manage.deleteConfirm")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
