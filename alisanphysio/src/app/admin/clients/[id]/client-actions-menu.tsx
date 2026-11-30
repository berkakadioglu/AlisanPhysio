"use client";

import { useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Ellipsis } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import type { Role } from "@/lib/types";
import { useI18n } from "@/app/i18n-provider";
import Popover, { PopDivider, popDangerItemClass, popItemClass, type PopoverHandle } from "./popover";
import { ChangeRoleDialog, DeleteClientDialog, ManageModal } from "./manage-client-button";
import { ResetModal } from "./reset-password-button";
import { SendModal } from "./send-notification-button";
import { iconButton } from "./ui";

type Dialog = "edit" | "reset" | "notify" | "role" | "delete";

/**
 * The client page's ⋯: Edit details, Reset password, Send a notification,
 * Change role… (admins, never your own row) and, after a divider, Delete
 * client… (admins, clients only). Each item opens the existing dialog; when
 * it closes, focus goes back to ⋯. `?manage=1` (an unnamed client from the
 * list) opens Edit details on arrival, as before.
 */
export default function ClientActionsMenu({
  clientId,
  fullName,
  email,
  language,
  height,
  role,
  displayName,
  firstName,
  isAdmin,
  isSelf,
  openDetails = false,
}: {
  clientId: string;
  fullName: string;
  email: string;
  language: Lang;
  height: number | null;
  role: Role;
  displayName: string;
  firstName: string;
  isAdmin: boolean;
  isSelf: boolean;
  openDetails?: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const menu = useRef<PopoverHandle>(null);
  const [dialog, setDialog] = useState<Dialog | null>(openDetails ? "edit" : null);
  const canChangeRole = isAdmin && !isSelf;
  const canDelete = isAdmin && !isSelf && role === "client";

  function open(next: Dialog) {
    menu.current?.close(false);
    setDialog(next);
  }

  function close() {
    if (dialog === "edit" && openDetails) router.replace(pathname);
    setDialog(null);
    menu.current?.focusTrigger();
  }

  return (
    <>
      <Popover
        handleRef={menu}
        label={t("acp.moreActions", { name: firstName })}
        trigger={<Ellipsis className="h-5 w-5" aria-hidden />}
        triggerClassName={iconButton}
        width={280}
      >
        <button type="button" data-twa-pop-item className={popItemClass} onClick={() => open("edit")}>
          {t("acp.editDetails")}
        </button>
        <button type="button" data-twa-pop-item className={popItemClass} onClick={() => open("reset")}>
          {t("admin.resetPassword")}
        </button>
        <button type="button" data-twa-pop-item className={popItemClass} onClick={() => open("notify")}>
          {t("acp.sendNotification")}
        </button>
        {canChangeRole && (
          <>
            <PopDivider />
            <button type="button" data-twa-pop-item className={popItemClass} onClick={() => open("role")}>
              {t("acp.changeRole")}
            </button>
          </>
        )}
        {canDelete && (
          <>
            <PopDivider />
            <button type="button" data-twa-pop-item className={popDangerItemClass} onClick={() => open("delete")}>
              {t("acp.deleteClient")}
            </button>
          </>
        )}
      </Popover>

      {dialog === "edit" && (
        <ManageModal
          clientId={clientId}
          initialName={fullName}
          initialEmail={email}
          initialLang={language}
          initialHeight={height != null ? String(height) : ""}
          onClose={close}
        />
      )}
      {dialog === "reset" && <ResetModal clientId={clientId} onClose={close} />}
      {dialog === "notify" && <SendModal userId={clientId} userName={displayName} onClose={close} />}
      {dialog === "role" && canChangeRole && (
        <ChangeRoleDialog userId={clientId} userName={displayName} initialRole={role} onClose={close} />
      )}
      {dialog === "delete" && canDelete && <DeleteClientDialog clientId={clientId} onClose={close} />}
    </>
  );
}
