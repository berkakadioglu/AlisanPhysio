import type { Metadata } from "next";
import { requireStaff } from "@/lib/admin-auth";
import { pageTitle } from "@/lib/brand";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { monthParam } from "@/lib/shelf";
import { loadShelf } from "@/lib/shelf-data";
import { createAdminClient } from "@/lib/supabase/admin";
import AdminHeader from "./admin-header";
import ShelfView from "./shelf/shelf-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle(t(await getLang(), "nav.programs")) };
}

/** Emails live in the auth schema, which RLS does not open: read on the server, only to show them. */
async function loadEmails(): Promise<ReadonlyMap<string, string>> {
  const { data } = await createAdminClient().auth.admin.listUsers({ page: 1, perPage: 1000 });
  return new Map(data.users.map((u) => [u.id, u.email ?? ""]));
}

export default async function AdminHomePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const [{ supabase, profile }, lang, query] = await Promise.all([requireStaff(), getLang(), searchParams]);
  const asked = monthParam(query.month);
  const [page, { error: noUsernames }] = await Promise.all([
    loadShelf(supabase, { asked, timeZone: profile.timezone, lang, staffToo: profile.role === "admin", emails: loadEmails() }),
    // Before migration 0024 there are none: the form for a new client leaves them out.
    supabase.from("profiles").select("username").limit(1),
  ]);
  return (
    <div className="min-h-dvh">
      <AdminHeader />
      <main className="mx-auto max-w-7xl px-4 pb-12 pt-6 sm:px-6">
        <ShelfView lang={lang} page={page} chosen={asked === page.month} usernames={!noUsernames} />
      </main>
    </div>
  );
}
