import type { Metadata } from "next";
import { requireStaff } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { pageTitle } from "@/lib/brand";
import type { Role } from "@/lib/types";
import AdminHeader from "./admin-header";
import AdminUsersView, { type AdminUser } from "./admin-clients-view";

export const metadata: Metadata = {
  title: pageTitle("Users"),
};

type ProfileRow = {
  id: string;
  full_name: string | null;
  role: Role;
  created_at: string;
  program_reviews: { count: number }[];
};

export default async function AdminHomePage() {
  // Staff (admin OR manager) may view the user list.
  const { supabase } = await requireStaff();

  // ALL users + their review counts. Staff read every profile via RLS
  // (profiles_select_staff). Grouped into tabs client-side.
  const { data: profiles } = await supabase
    .from("profiles")
    .select(
      "id, full_name, role, created_at, program_reviews(count)",
    )
    .order("created_at", { ascending: true })
    .returns<ProfileRow[]>();

  // Before migration 0024 there are none: the form for a new client leaves them out.
  const { error: noUsernames } = await supabase.from("profiles").select("username").limit(1);

  // Emails live in the auth schema (not RLS-readable), so we read them
  // server-side with the admin client purely for display.
  const admin = createAdminClient();
  const { data: userList } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const emailById = new Map(userList.users.map((u) => [u.id, u.email ?? ""]));

  const users: AdminUser[] = (profiles ?? []).map((p) => ({
    id: p.id,
    name: p.full_name?.trim() || null,
    email: emailById.get(p.id) ?? "",
    role: p.role,
    reviewCount: p.program_reviews[0]?.count ?? 0,
  }));

  return (
    <div className="min-h-screen">
      <AdminHeader container="max-w-3xl" />

      <main className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-14">
        <AdminUsersView users={users} usernames={!noUsernames} />
      </main>
    </div>
  );
}
