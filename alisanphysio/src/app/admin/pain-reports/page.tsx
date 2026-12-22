import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireStaff } from "@/lib/admin-auth";
import { pageTitle } from "@/lib/brand";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { programTimeZone } from "@/lib/month";
import { reportState, whenText } from "@/lib/pain-desk";
import { loadDesk, placeOf } from "@/lib/pain-desk-data";
import { isUuid } from "@/lib/records";
import AdminHeader from "../admin-header";
import ReportDetail, { type ReportView } from "./report-detail";
import ReportList, { type ReportRow } from "./report-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle(t(await getLang(), "reports.title")) };
}

/**
 * "Hurts?" from Alişan's side: the list on the left, one report on the right.
 * On a phone it is one or the other. ?report= opens one, ?client= keeps to one
 * client.
 */
export default async function PainReportsPage({ searchParams }: { searchParams: Promise<{ report?: string; client?: string }> }) {
  const [{ supabase, profile }, lang, query] = await Promise.all([requireStaff(), getLang(), searchParams]);
  const clientId = isUuid(query.client) ? query.client : null;
  const asked = isUuid(query.report) ? query.report : null;
  const { reports, clients, adjustments } = await loadDesk(supabase, { clientId, reportId: asked });
  const chosen = reports.find((r) => r.id === asked) ?? null;
  // Beside the list there is room: without a choice the newest one stands there.
  const selected = chosen ?? reports[0] ?? null;
  const now = new Date();
  const timeZone = programTimeZone(profile.timezone);

  const rows: ReportRow[] = reports.map((r) => {
    const state = reportState(r, adjustments.get(r.program ?? "") ?? []);
    return {
      id: r.id,
      name: clients.get(r.clientId)?.name ?? "?",
      exercise: r.name,
      picture: r.picture,
      level: r.level,
      when: whenText(lang, r.at, now, timeZone),
      state: state && t(lang, `reports.${state}`),
      unseen: r.seenAt === null,
    };
  });

  let view: ReportView | null = null;
  if (selected) {
    const client = clients.get(selected.clientId) ?? { id: selected.clientId, name: "?", firstName: "?", lang };
    const place = await placeOf(supabase, selected, lang, profile.timezone);
    view = {
      report: selected,
      client,
      when: whenText(lang, selected.at, now, timeZone),
      fineWhen: selected.fineAt === null ? null : whenText(lang, selected.fineAt, now, timeZone),
      place: place && { programId: place.programId, shown: place.shown, active: place.active },
    };
  }
  const filtered = clientId ? (clients.get(clientId)?.name ?? null) : null;
  const base = `/admin/pain-reports${clientId ? `?client=${clientId}` : ""}`;

  return (
    <div className="flex min-h-dvh flex-col">
      <AdminHeader />
      <main className="mx-auto w-full max-w-7xl flex-1 md:grid md:grid-cols-[minmax(270px,372px)_minmax(0,1fr)]">
        <div className={`border-border px-2.5 py-4 md:border-r ${chosen ? "hidden md:block" : ""}`}>
          <h1 className="mx-2.5 font-display text-[21px] font-extrabold leading-tight tracking-tight text-foreground">{t(lang, "reports.title")}</h1>
          {filtered && (
            <p className="mx-2.5 mt-1 flex flex-wrap items-center gap-x-3 text-[15px] text-muted-foreground">
              {t(lang, "reports.of", { name: filtered })}
              <Link href="/admin/pain-reports" className="inline-flex min-h-11 items-center font-semibold text-brand">
                {t(lang, "reports.everyone")}
              </Link>
            </p>
          )}
          {rows.length > 0 ? (
            <ReportList lang={lang} rows={rows} base={base} selected={selected?.id ?? null} chosen={chosen !== null} />
          ) : (
            <div className="mx-2.5 mt-3 text-muted-foreground">
              <p>{t(lang, "reports.empty")}</p>
              <p className="mt-1 text-[15px]">{t(lang, "reports.emptyBody")}</p>
            </div>
          )}
        </div>
        {view && (
          <div className={`px-4 pb-12 pt-3 md:px-8 md:pt-5 ${chosen ? "" : "hidden md:block"}`}>
            <Link href={base} className="mb-1 inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-brand md:hidden">
              <ChevronLeft aria-hidden className="size-[18px]" />
              {t(lang, "reports.back")}
            </Link>
            <ReportDetail key={view.report.id} lang={lang} view={view} chosen={chosen !== null} />
          </div>
        )}
      </main>
    </div>
  );
}
