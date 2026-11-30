"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import type { Lang } from "@/lib/i18n";
import type { Role } from "@/lib/types";
import { useI18n } from "@/app/i18n-provider";
import { useToast } from "@/app/toast";
import LanguageSelect from "@/app/admin/language-select";
import RoleSelect from "@/app/admin/role-select";
import { assignRole, deleteClient, updateClient } from "@/app/admin/actions";
import { useModal } from "./use-modal";

const inputClass =
  "w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground shadow-sm outline-none transition focus:border-brand/40 focus:ring-2 focus:ring-brand/15";

/**
 * "Edit details" (the ⋯ menu): name, email, language and height. Role and
 * delete have their own items in the menu (ChangeRoleDialog, DeleteClientDialog).
 */
export function ManageModal({
  clientId,
  initialName,
  initialEmail,
  initialLang,
  initialHeight,
  onClose,
}: {
  clientId: string;
  initialName: string;
  initialEmail: string;
  initialLang: Lang;
  initialHeight: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const panelRef = useModal(onClose);
  const titleId = useId();
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [language, setLanguage] = useState<Lang>(initialLang);
  const [height, setHeight] = useState(initialHeight);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const res = await updateClient({
      clientId,
      fullName: name,
      email,
      language,
      height,
    });
    if (!res.ok) {
      setError(res.error);
      setPending(false);
      return;
    }
    toast(t("toast.clientUpdated"));
    router.refresh();
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-surface p-6 shadow-lift sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="font-display text-xl font-bold text-foreground">
          {t("acp.editDetails")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("manage.subtitle")}</p>

        <form onSubmit={submit} autoComplete="off" className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-foreground">
              {t("manage.fullName")}
            </label>
            <input
              type="text"
              autoComplete="off"
              name="client-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
              placeholder="Deniz Aydın"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-foreground">
              {t("manage.email")}
            </label>
            <input
              type="email"
              autoComplete="off"
              name="client-email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
              placeholder="name@trainwithalisan.local"
            />
            <p className="text-xs text-subtle-foreground">{t("manage.emailHint")}</p>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-foreground">
              {t("profile.height")}
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="50"
              max="260"
              name="client-height"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
              className={`${inputClass} max-w-40`}
              placeholder="170"
            />
            <p className="text-xs text-subtle-foreground">{t("acp.heightHint")}</p>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-foreground">
              {t("lang.label")}
            </label>
            <LanguageSelect value={language} onChange={setLanguage} />
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-danger-tint px-3.5 py-2.5 text-sm text-danger"
            >
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-xl px-4 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-pill hover:text-foreground"
            >
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              disabled={pending}
              className="min-h-11 rounded-xl bg-brand-solid px-4 py-2.5 text-sm font-semibold text-brand-solid-fg shadow-soft transition hover:bg-brand-solid-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? t("common.saving") : t("manage.save")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * "Change role…" (admins only, never on your own row): Client / Admin through
 * assignRole, which is requireAdmin and refuses your own row too.
 */
export function ChangeRoleDialog({
  userId,
  userName,
  initialRole,
  onClose,
}: {
  userId: string;
  userName: string;
  initialRole: Role;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const panelRef = useModal(onClose);
  const titleId = useId();
  const [role, setRole] = useState<Role>(initialRole);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    setError(null);
    setPending(true);
    const res = await assignRole({ userId, role });
    if (!res.ok) {
      setError(res.error);
      setPending(false);
      return;
    }
    toast(t("toast.roleUpdated"));
    router.refresh();
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-surface p-6 shadow-lift sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="font-display text-xl font-bold text-foreground">
          {t("acp.roleTitle")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("acp.roleFor", { name: userName })} {t("manage.roleHint")}
        </p>

        <div className="mt-5 space-y-1.5">
          <p className="text-sm font-medium text-foreground">{t("manage.role")}</p>
          <RoleSelect value={role} onChange={setRole} />
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-danger-tint px-3.5 py-2.5 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-xl px-4 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-pill hover:text-foreground"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={pending || role === initialRole}
            className="min-h-11 rounded-xl bg-brand-solid px-4 py-2.5 text-sm font-semibold text-brand-solid-fg shadow-soft transition hover:bg-brand-solid-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending ? t("common.saving") : t("common.save")}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * "Delete client…": the permanent delete behind an explicit confirm (moved
 * out of the old Manage dialog unchanged). ADMIN ONLY: managers never see it
 * and deleteClient is requireAdmin (and only deletes role = client).
 */
export function DeleteClientDialog({
  clientId,
  onClose,
}: {
  clientId: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const panelRef = useModal(onClose);
  const titleId = useId();
  const [ack, setAck] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function doDelete() {
    setDeleteError(null);
    setDeleting(true);
    const res = await deleteClient({ clientId });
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-surface p-6 shadow-lift sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rounded-xl border border-danger-border bg-danger-tint p-4">
          <h2 id={titleId} className="font-display text-sm font-bold text-danger">
            {t("manage.deleteHeading")}
          </h2>
          <p className="mt-1.5 text-sm text-danger">
            {t("manage.deleteWarning")}
          </p>
          <label className="mt-3 flex min-h-11 items-start gap-2 text-sm text-danger">
            <input
              type="checkbox"
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--danger-solid)]"
            />
            <span>{t("manage.deleteConfirmCheck")}</span>
          </label>

          {deleteError && (
            <p role="alert" className="mt-2 text-sm font-medium text-danger">
              {deleteError}
            </p>
          )}

          <div className="mt-3 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-xl px-4 py-2.5 text-sm font-medium text-danger transition hover:bg-danger-tint-hover"
            >
              {t("common.cancel")}
            </button>
            <button
              type="button"
              onClick={doDelete}
              disabled={!ack || deleting}
              className="min-h-11 rounded-xl bg-danger-solid px-4 py-2.5 text-sm font-semibold text-white shadow-soft transition hover:bg-danger-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {deleting ? t("manage.deleting") : t("manage.deleteConfirm")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
