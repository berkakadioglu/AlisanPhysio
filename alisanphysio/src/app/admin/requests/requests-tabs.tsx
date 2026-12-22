import Link from "next/link";
import LinkPulse from "@/components/client-home/link-pulse";
import { t, type Lang } from "@/lib/i18n";
import { staffCounts } from "@/lib/staff-counts";

/** Requests holds two lists: the assessment forms and the free calls. Managers only see the calls. */
export default async function RequestsTabs({ active, lang }: { active: "forms" | "calls"; lang: Lang }) {
  const counts = await staffCounts();
  if (!counts.admin) return null;
  const tabs = [
    { key: "forms", href: "/admin/requests", label: t(lang, "requests.tabForms"), count: counts.forms },
    { key: "calls", href: "/admin/fms", label: t(lang, "requests.tabCalls"), count: counts.calls },
  ] as const;
  return (
    <nav aria-label={t(lang, "requests.tabs")} className="mb-6 flex w-full gap-1 rounded-[15px] bg-pill p-1 sm:w-fit" data-twa-request-tabs>
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === active ? "page" : undefined}
          className={`flex min-h-11 flex-1 items-center justify-center rounded-[11px] px-2.5 text-center text-[15px] font-semibold leading-tight transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:flex-none sm:px-4 sm:text-[15.5px] ${
            tab.key === active ? "bg-brand-solid text-brand-solid-fg" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <LinkPulse className="inline-flex items-center gap-2">
            {tab.label}
            {tab.count > 0 && (
              <span className="inline-flex h-[21px] min-w-[21px] items-center justify-center rounded-full bg-play-badge px-1.5 text-[13px] font-bold tabular-nums text-play-badge-fg">
                <span aria-hidden>{tab.count}</span>
                <span className="sr-only">{t(lang, "nav.newCount", { n: tab.count })}</span>
              </span>
            )}
          </LinkPulse>
        </Link>
      ))}
    </nav>
  );
}
