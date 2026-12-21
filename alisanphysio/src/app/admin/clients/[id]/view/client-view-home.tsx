import { notFound } from "next/navigation";
import ClientHome from "@/components/client-home/client-home";
import { requireStaff } from "@/lib/admin-auth";
import { isProgramId } from "@/lib/catalog-programs";
import { clientViewBase } from "@/lib/client-view";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { loadProgramPage } from "@/lib/program-home-data";

/** The client's home (`programId` null) or one of their months, as they see it, read-only. */
export default async function ClientViewHome({ clientId, programId }: { clientId: string; programId: string | null }) {
  if (!isProgramId(clientId) || (programId !== null && !isProgramId(programId))) notFound();
  const { supabase } = await requireStaff();
  const lang = await getLang();
  const base = clientViewBase(clientId);

  // Scoped to the CLIENT being viewed, not to the signed-in staff member.
  const page = await loadProgramPage(supabase, {
    clientId,
    programId,
    lang,
    base,
    readOnly: true,
    fallbackName: t(lang, "dash.clientFallback"),
  });
  if (!page) notFound();
  return <ClientHome key={page.program?.id ?? "empty"} lang={lang} base={base} page={page} readOnly />;
}
