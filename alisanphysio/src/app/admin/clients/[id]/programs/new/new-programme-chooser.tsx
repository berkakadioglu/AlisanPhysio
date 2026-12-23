"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronDown, RotateCw } from "lucide-react";
import { useI18n } from "@/app/i18n-provider";
import { daysCount } from "@/lib/i18n";
import { dayAndMonth } from "@/lib/week";
import { picksToParam, type DayPick } from "@/lib/saved-day-picks";
import { catalogueHref, newProgramHref } from "@/lib/shelf";
import type { TemplateWithExercises } from "@/lib/types";
import SavedDayPicker from "@/app/admin/editor/saved-day-picker";

/** A previous programme of this client, most recent first. */
export interface ProgrammeChoice {
  id: string;
  title: string;
  /** "2026-11-01", and where it stands from the client's today. */
  month: string;
  when: "past" | "now" | "later";
  /** "November": the programme's month. */
  from: string;
  /** "December": the month a copy is for. */
  to: string;
  /** "3 days · Upper body · Lower body · 49 exercises" */
  summary: string;
}

const primary =
  "inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-solid px-5 text-[15px] font-semibold text-brand-solid-fg shadow-soft transition hover:bg-brand-solid-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";

const WAY =
  "flex min-h-[76px] flex-col justify-center rounded-xl px-4 py-3 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";
const WAY_MAIN = `${WAY} bg-brand-solid text-brand-solid-fg shadow-soft hover:bg-brand-solid-hover`;
const WAY_QUIET = `${WAY} border border-border bg-surface text-foreground hover:border-brand/40`;

/**
 * The "+ New programme" page: continue from the latest month (a copy, like
 * ?copyFrom; a second programme for that same month; or the one they have),
 * build it from saved days (multi-select, pick order = day
 * order, blank days allowed), or a full catalogue programme. Every path only
 * opens the editor with ids in the URL; nothing is written until Save there.
 */
export default function NewProgrammeChooser({
  clientId,
  clientName,
  month,
  monthLabel,
  programmes,
  savedDays,
  savedDaysFailed,
  allowCatalogue,
}: {
  clientId: string;
  clientName: string;
  /** The month "Write" was tapped in; every path carries it on. Null = each path finds its own. */
  month: string | null;
  monthLabel: string;
  programmes: ProgrammeChoice[];
  savedDays: TemplateWithExercises[];
  savedDaysFailed: boolean;
  allowCatalogue: boolean;
}) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [picks, setPicks] = useState<DayPick[]>([]);
  const [latest, ...older] = programmes;
  const count = picks.length;
  const firstName = clientName.split(/\s+/)[0];

  function openEditor() {
    if (count === 0) return;
    router.push(newProgramHref(clientId, month, { days: picksToParam(picks) }));
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <Link
          href={`/admin/clients/${clientId}`}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
        >
          <span aria-hidden>←</span> {t("np.back", { name: clientName })}
        </Link>
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-foreground">{t("np.title")}</h1>
        <p className="text-[15px] text-muted-foreground">{t("np.for", { name: clientName, month: monthLabel })}</p>
      </div>

      {latest && (
        <section className="rounded-2xl border border-border bg-surface p-5">
          <div className="min-w-0 space-y-1">
            <h2 className="text-[17px] font-bold text-foreground">{t("np.continueFrom", { month: latest.from })}</h2>
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{latest.summary}</p>
          </div>
          <div className={`mt-4 grid gap-2.5 ${latest.when === "past" ? "md:max-w-[340px]" : "md:grid-cols-3"}`} data-twa-ways>
            <Link href={newProgramHref(clientId, month, { copyFrom: latest.id })} className={WAY_MAIN}>
              <span className="text-[15px] font-semibold">{t("client.copyTo", { month: latest.to })}</span>
              <span className="mt-0.5 text-[13px] leading-snug opacity-85">{t("np.copyBody", { from: latest.from })}</span>
            </Link>
            {latest.when !== "past" && (
              <>
                <Link href={newProgramHref(clientId, latest.month, { copyFrom: latest.id, second: true })} className={WAY_QUIET}>
                  <span className="text-[15px] font-semibold">{t("np.second", { month: latest.from })}</span>
                  <span className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
                    {latest.when === "now"
                      ? t("np.secondToday", { name: firstName })
                      : t("np.secondFrom", { name: firstName, day: dayAndMonth(lang, latest.month) })}
                  </span>
                </Link>
                <Link href={`/admin/clients/${clientId}/programs/${latest.id}/edit`} className={WAY_QUIET}>
                  <span className="text-[15px] font-semibold">{t("client.edit", { month: latest.from })}</span>
                  <span className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{t("np.editBody")}</span>
                </Link>
              </>
            )}
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-subtle-foreground">{t("np.continueBody")}</p>
          {older.length > 0 && (
            <details className="group mt-4 border-t border-border pt-2">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                {t("np.otherMonths")}
                <ChevronDown className="h-4 w-4 transition group-open:rotate-180" aria-hidden />
              </summary>
              <ul className="mt-1 space-y-1.5">
                {older.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={newProgramHref(clientId, month, { copyFrom: p.id })}
                      className="flex min-h-12 items-center gap-3 rounded-xl border border-border px-3.5 py-2 transition hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{p.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{p.summary}</span>
                      </span>
                      <span aria-hidden className="text-subtle-foreground">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      <div className="flex items-center gap-3">
        <h2 className="flex-none text-xs font-bold uppercase tracking-widest text-muted-foreground">
          {t("np.orSavedDays")}
        </h2>
        <span aria-hidden className="h-px flex-1 bg-border" />
      </div>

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
        onSubmit={openEditor}
        note={t("np.copyNote")}
        action={
          <button type="button" onClick={openEditor} disabled={count === 0} className={`${primary} w-full disabled:cursor-not-allowed disabled:opacity-50`}>
            {count === 0 ? t("np.open") : t("np.openN", { days: daysCount(lang, count) })}
          </button>
        }
      />

      {allowCatalogue && (
        <Link
          href={catalogueHref(clientId, month)}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-2 hover:underline"
        >
          {t("np.catalogue")}
        </Link>
      )}
    </div>
  );
}
