import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ClientHome from "@/components/client-home/client-home";
import StudioCredit from "@/components/studio-credit";
import { pageTitle } from "@/lib/brand";
import { DASHBOARD_BASE } from "@/lib/client-view";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { loadProgramPage } from "@/lib/program-home-data";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle(t(await getLang(), "dash.tab.programme")) };
}

/** The client's home: this month's program in the chat with Alişan. */
export default async function DashboardPage() {
  const supabase = await createClient();
  const lang = await getLang();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const page = await loadProgramPage(supabase, {
    clientId: user.id,
    programId: null,
    lang,
    base: DASHBOARD_BASE,
    readOnly: false,
    fallbackName: user.email?.split("@")[0] || t(lang, "dash.clientFallback"),
  });
  if (!page) redirect("/login");
  return <ClientHome key={page.program?.id ?? "empty"} lang={lang} base={DASHBOARD_BASE} page={page} credit={<StudioCredit lang={lang} />} />;
}
