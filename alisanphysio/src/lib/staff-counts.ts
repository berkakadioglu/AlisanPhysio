import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireStaff } from "@/lib/admin-auth";

/** Pain reports Alişan has not opened. Before migration 0025 there is no such table, and so no number. */
export const newPainReports = async (supabase: SupabaseClient): Promise<number> =>
  (await supabase.from("pain_reports").select("id", { count: "exact", head: true }).is("seen_at", null)).count ?? 0;

/** Free calls that are booked and still to come. */
export const upcomingCalls = async (supabase: SupabaseClient): Promise<number> =>
  (await supabase.from("fms_bookings").select("id", { count: "exact", head: true }).eq("status", "booked").gte("starts_at", new Date().toISOString())).count ?? 0;

/** The small numbers in the staff header: what waits for Alişan. Once per page, for the header and the tabs. */
export const staffCounts = cache(async (): Promise<{ admin: boolean; pain: number; forms: number; calls: number }> => {
  const { supabase, profile } = await requireStaff();
  const admin = profile.role === "admin";
  const [pain, forms, calls] = await Promise.all([
    newPainReports(supabase),
    admin
      ? supabase.from("assessment_requests").select("id", { count: "exact", head: true }).eq("status", "new")
      : Promise.resolve({ count: 0 }),
    upcomingCalls(supabase),
  ]);
  return { admin, pain, forms: forms.count ?? 0, calls };
});
