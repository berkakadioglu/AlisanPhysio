import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ProgressView from "@/components/progress/progress-view";
import { pageTitle } from "@/lib/brand";
import { DASHBOARD_BASE } from "@/lib/client-view";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { loadProgress } from "@/lib/progress-data";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle(t(await getLang(), "dash.tab.progress")) };
}

export default async function ProgressPage() {
  const [supabase, lang] = await Promise.all([createClient(), getLang()]);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <main id="main-content">
      <ProgressView lang={lang} home={DASHBOARD_BASE} clientId={user.id} data={await loadProgress(supabase, user.id, lang)} />
    </main>
  );
}
