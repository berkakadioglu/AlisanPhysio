import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ClientShell, { type ClientTab } from "@/components/client-home/client-shell";
import SaveTimeZone from "@/components/client-home/save-time-zone";
import StudioCredit from "@/components/studio-credit";
import { DASHBOARD_BASE } from "@/lib/client-view";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { loadClientMenu } from "@/lib/program-home-data";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";

// Inherited by every /dashboard page (their metadata only sets a title).
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/** The tabs around the client's pages (/dashboard/*), which staff use for their own program too. */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("nutrition_enabled, timezone, full_name, role, created_at")
    .eq("id", user.id)
    .maybeSingle<{ nutrition_enabled: boolean; timezone: string | null; full_name: string | null; role: Role | null; created_at: string | null }>();
  const menu = await loadClientMenu(supabase, user.id, lang, profile, user.email?.split("@")[0] || t(lang, "dash.clientFallback"));

  const tabs: ClientTab[] = [
    { id: "program", href: DASHBOARD_BASE, label: t(lang, "dash.tab.programme") },
    { id: "progress", href: `${DASHBOARD_BASE}/progress`, label: t(lang, "dash.tab.progress") },
    ...(profile?.nutrition_enabled
      ? [{ id: "nutrition" as const, href: `${DASHBOARD_BASE}/nutrition`, label: t(lang, "dash.tab.nutrition") }]
      : []),
  ];

  return (
    <ClientShell base={DASHBOARD_BASE} tabs={tabs} label={t(lang, "dash.navigationLabel")} lang={lang} menu={menu} footer={<StudioCredit lang={lang} />}>
      {children}
      {profile && !profile.timezone && <SaveTimeZone />}
    </ClientShell>
  );
}
