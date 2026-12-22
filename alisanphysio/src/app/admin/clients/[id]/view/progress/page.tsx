import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProgressView from "@/components/progress/progress-view";
import { requireStaff } from "@/lib/admin-auth";
import { pageTitle } from "@/lib/brand";
import { isProgramId } from "@/lib/catalog-programs";
import { clientViewBase } from "@/lib/client-view";
import { getLang } from "@/lib/i18n-server";
import { loadProgress } from "@/lib/progress-data";

export const metadata: Metadata = {
  title: pageTitle("Progress"),
};

/** Staff "view as client": the client's own Progress page, read-only. */
export default async function ClientViewProgressPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isProgramId(id)) notFound();
  const { supabase } = await requireStaff();
  const lang = await getLang();

  return (
    <main id="main-content">
      <ProgressView lang={lang} home={clientViewBase(id)} clientId={id} data={await loadProgress(supabase, id, lang)} readOnly />
    </main>
  );
}
