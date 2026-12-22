import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import ClientHome from "@/components/client-home/client-home";
import StudioCredit from "@/components/studio-credit";
import { createClient } from "@/lib/supabase/server";
import { pageTitle } from "@/lib/brand";
import { isProgramId } from "@/lib/catalog-programs";
import { DASHBOARD_BASE } from "@/lib/client-view";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { loadProgramPage } from "@/lib/program-home-data";
import { openDayFromParam } from "@/lib/share-link";

type Props = {
  params: Promise<{ programId: string }>;
  searchParams: Promise<{ day?: string | string[] }>;
};

/** "Upper body | Train with Alisan" on a day's address, else "Program | ...". */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ programId }, { day }, lang] = await Promise.all([params, searchParams, getLang()]);
  const fallback = pageTitle(t(lang, "dash.tab.programme"));
  if (!day || !isProgramId(programId)) return { title: fallback };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { title: fallback };
  const { data: days } = await supabase
    .from("program_days")
    .select("title, order_index, exercises(id), programs!inner(client_id)")
    .eq("program_id", programId)
    .eq("programs.client_id", user.id)
    .order("order_index", { ascending: true })
    .returns<{ title: string | null; exercises: { id: string }[] }[]>();
  // The page leaves out days without exercises, so their numbers do too.
  const shown = (days ?? []).filter((d) => d.exercises.length > 0);
  const open = openDayFromParam(day, shown.length);
  const title = open === null ? null : shown[open].title?.trim();
  return { title: title ? pageTitle(title) : fallback };
}

/** One month's program: the same chat as the home. */
export default async function ProgramPage({ params }: Props) {
  const { programId } = await params;
  if (!isProgramId(programId)) notFound();
  const supabase = await createClient();
  const lang = await getLang();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Another client's month is "not found", exactly like one that never was.
  const page = await loadProgramPage(supabase, {
    clientId: user.id,
    programId,
    lang,
    base: DASHBOARD_BASE,
    readOnly: false,
    fallbackName: user.email?.split("@")[0] || t(lang, "dash.clientFallback"),
  });
  if (!page) notFound();
  return <ClientHome key={programId} lang={lang} base={DASHBOARD_BASE} page={page} credit={<StudioCredit lang={lang} />} />;
}
