import Link from "next/link";
import { notFound } from "next/navigation";
import { Eye } from "lucide-react";
import ClientShell, { type ClientTab } from "@/components/client-home/client-shell";
import { requireStaff } from "@/lib/admin-auth";
import { isProgramId } from "@/lib/catalog-programs";
import { clientViewBase } from "@/lib/client-view";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { createAdminClient } from "@/lib/supabase/admin";
import AdminHeader from "@/app/admin/admin-header";

/**
 * Staff "view as client" shell: the client's own pages and tabs, read-only,
 * under a sticky banner. Staff keep their own session; nothing here writes.
 * The admin layout already renders the studio credit, so the shell gets no footer.
 */
export default async function ClientViewLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isProgramId(id)) notFound();

  const { supabase } = await requireStaff();
  const lang = await getLang();

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, nutrition_enabled")
    .eq("id", id)
    .maybeSingle<{ id: string; full_name: string | null; nutrition_enabled: boolean }>();
  if (!profile) notFound();

  // The email is only the name fallback for clients without a full name.
  let name = profile.full_name?.trim();
  if (!name) {
    const { data: authUser } = await createAdminClient().auth.admin.getUserById(id);
    name = authUser?.user?.email?.split("@")[0] || t(lang, "dash.clientFallback");
  }

  const base = clientViewBase(id);
  const tabs: ClientTab[] = [
    { id: "program", href: base, label: t(lang, "dash.tab.programme") },
    { id: "progress", href: `${base}/progress`, label: t(lang, "dash.tab.progress") },
    ...(profile.nutrition_enabled
      ? [{ id: "nutrition" as const, href: `${base}/nutrition`, label: t(lang, "dash.tab.nutrition") }]
      : []),
  ];

  return (
    <>
      <AdminHeader container="max-w-6xl" />
      <div role="status" className="sticky top-0 z-30 border-b border-brand/25 bg-brand-tint">
        <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2.5 text-sm sm:px-6 lg:px-8">
          <span className="inline-flex min-w-0 items-center gap-2 font-semibold text-brand">
            <Eye className="h-4 w-4 flex-none" aria-hidden />
            <span className="min-w-0 break-words">{t(lang, "view.banner", { name })}</span>
          </span>
          <Link
            href={`/admin/clients/${id}`}
            className="ml-auto inline-flex min-h-11 items-center gap-1 rounded font-medium text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <span aria-hidden>←</span> {t(lang, "admin.backToClient")}
          </Link>
        </div>
      </div>
      <ClientShell base={base} tabs={tabs} label={t(lang, "dash.navigationLabel")} preview>
        {children}
      </ClientShell>
    </>
  );
}
