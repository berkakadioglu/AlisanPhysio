import { cache } from "react";
import { requireStaff } from "@/lib/admin-auth";

/** The small numbers in the staff header: what waits for Alişan. Once per page, for the header and the tabs. */
export const staffCounts = cache(async (): Promise<{ admin: boolean; pain: number; forms: number; calls: number }> => {
  const { supabase, profile } = await requireStaff();
  const admin = profile.role === "admin";
  const [pain, forms, calls] = await Promise.all([
    // Before migration 0025 there is no such table, and so no number.
    supabase.from("pain_reports").select("id", { count: "exact", head: true }).is("seen_at", null),
    admin
      ? supabase.from("assessment_requests").select("id", { count: "exact", head: true }).eq("status", "new")
      : Promise.resolve({ count: 0 }),
    supabase.from("fms_bookings").select("id", { count: "exact", head: true }).eq("status", "booked").gte("starts_at", new Date().toISOString()),
  ]);
  return { admin, pain: pain.count ?? 0, forms: forms.count ?? 0, calls: calls.count ?? 0 };
});
