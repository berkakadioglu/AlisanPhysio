"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { useI18n } from "@/app/i18n-provider";
import { setNutritionEnabled } from "@/app/admin/nutrition-toggle-action";
import Popover, { PopDivider, popItemClass } from "./popover";
import { secondaryButton } from "./ui";

/**
 * The one nutrition control on the client page: "Nutrition: on / off" (a dot
 * shows the state) opens a small panel with "Open nutrition plan →" and the
 * switch "Show nutrition to <first name>" (setNutritionEnabled; on a failure
 * the switch stays as it was and an error shows, as the old toggle did).
 */
export default function NutritionToggle({
  clientId,
  enabled,
  firstName,
}: {
  clientId: string;
  enabled: boolean;
  firstName: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const labelId = useId();
  const hintId = useId();

  async function toggle() {
    setPending(true);
    setError(false);
    try {
      const result = await setNutritionEnabled(clientId, !enabled);
      if (!result) setError(true);
      else router.refresh();
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <Popover
      trigger={
        <>
          <span
            aria-hidden
            className={`h-2.5 w-2.5 flex-none rounded-full ${enabled ? "bg-brand" : "border-2 border-muted-foreground"}`}
          />
          {t(enabled ? "nutrition.on" : "nutrition.off")}
          <ChevronDown className="h-4 w-4 flex-none text-muted-foreground" aria-hidden />
        </>
      }
      triggerClassName={`${secondaryButton} px-3.5`}
      panelLabel={t("dash.tab.nutrition")}
      onOpenChange={(open) => {
        if (!open) setError(false);
      }}
    >
      <Link href={`/admin/clients/${clientId}/nutrition`} data-twa-pop-item className={`${popItemClass} justify-between`}>
        {t("acp.nutritionOpen")} <span aria-hidden>→</span>
      </Link>
      <PopDivider />
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        aria-busy={pending || undefined}
        disabled={pending}
        onClick={toggle}
        data-twa-pop-item
        className={`${popItemClass} min-h-14 justify-between gap-3`}
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span id={labelId} className="[overflow-wrap:anywhere]">
            {t("acp.nutritionShow", { name: firstName })}
          </span>
          <span id={hintId} className="text-xs font-normal text-muted-foreground">
            {t("acp.nutritionHint")}
          </span>
        </span>
        <span
          aria-hidden
          className={`flex h-[26px] w-11 flex-none items-center rounded-full p-[3px] transition ${
            enabled ? "justify-end bg-brand-solid" : "justify-start bg-border"
          }`}
        >
          <span className="h-5 w-5 rounded-full bg-surface shadow" />
        </span>
      </button>
      {error && (
        <p role="alert" className="mx-1 mt-1 rounded-lg bg-danger-tint px-3 py-2 text-sm text-danger">
          {t("nutrition.error")}
        </p>
      )}
    </Popover>
  );
}
