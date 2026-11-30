"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, RotateCw } from "lucide-react";
import { useI18n } from "@/app/i18n-provider";
import { daysCount } from "@/lib/i18n";
import { picksToParam, type DayPick } from "@/lib/saved-day-picks";
import type { SourceClient } from "@/lib/programmes-library";
import type { TemplateWithExercises } from "@/lib/types";
import SavedDayPicker from "@/app/admin/editor/saved-day-picker";
import ClientProgrammePicker from "./client-programme-picker";

const BASE = "/admin/programs/new";

const primary =
  "inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-solid px-5 text-[15px] font-semibold text-brand-solid-fg shadow-soft transition hover:bg-brand-solid-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";

/** "Or build it from saved days" / "Or copy a client's programme". */
function OrHeading({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <h2 className="flex-none text-xs font-bold uppercase tracking-widest text-muted-foreground">{children}</h2>
      <span aria-hidden className="h-px flex-1 bg-border" />
    </div>
  );
}

/**
 * The Programmes library's "New programme" page, in the style of the client
 * new-programme page: a blank programme (?start=blank), built from saved days
 * (multi-pick, pick order = day order, ?days=), or a copy of a client's
 * programme (?from=). Every path only opens the catalogue editor with ids in
 * the URL; nothing is written until Save there.
 */
export default function LibraryChooser({
  clients,
  savedDays,
  savedDaysFailed,
}: {
  clients: SourceClient[];
  savedDays: TemplateWithExercises[];
  savedDaysFailed: boolean;
}) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [picks, setPicks] = useState<DayPick[]>([]);
  const count = picks.length;

  function openEditor() {
    if (count === 0) return;
    router.push(`${BASE}?days=${picksToParam(picks)}`);
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <Link
          href="/admin/programs"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
        >
          <span aria-hidden>←</span> {t("catalog.back")}
        </Link>
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-foreground">{t("np.title")}</h1>
        <p className="max-w-2xl text-[15px] text-muted-foreground">{t("pl.intro")}</p>
      </div>

      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-[17px] font-bold text-foreground">{t("pl.blank")}</h2>
            <p className="text-sm text-muted-foreground">{t("pl.blankBody")}</p>
          </div>
          <Link href={`${BASE}?start=blank`} className={`${primary} flex-none`}>
            {t("pl.startBlank")}
          </Link>
        </div>
      </section>

      <OrHeading>{t("np.orSavedDays")}</OrHeading>

      {savedDaysFailed && savedDays.length === 0 && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-danger-tint px-4 py-3 text-sm text-danger">
          <AlertTriangle className="h-4 w-4 flex-none" aria-hidden />
          <span className="min-w-0 flex-1">{t("sd.loadFailed")}</span>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 font-semibold text-foreground"
          >
            <RotateCw className="h-4 w-4" aria-hidden />
            {t("sd.tryAgain")}
          </button>
        </div>
      )}

      <SavedDayPicker
        savedDays={savedDays}
        picks={picks}
        onChange={setPicks}
        allowBlank
        autoFocusSearch={false}
        onSubmit={openEditor}
        note={t("np.copyNote")}
        action={
          <button
            type="button"
            onClick={openEditor}
            disabled={count === 0}
            className={`${primary} w-full disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {count === 0 ? t("np.open") : t("np.openN", { days: daysCount(lang, count) })}
          </button>
        }
      />

      <OrHeading>{t("pl.orClient")}</OrHeading>

      <ClientProgrammePicker clients={clients} />
    </div>
  );
}
