import { requireStaff } from "@/lib/admin-auth";
import { getLang } from "@/lib/i18n-server";
import { FMS_SETTINGS_COLUMNS } from "@/lib/fms-data";
import { FMS_STATUSES, type FmsBooking, type FmsSettings, type FmsStatus } from "@/lib/fms";
import { PREP_WINDOW_BEFORE_MS, findPrepRequest } from "@/lib/prep";
import AdminHeader from "@/app/admin/admin-header";
import RequestsTabs from "@/app/admin/requests/requests-tabs";
import FmsManager from "./fms-manager";
export default async function FmsAdminPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [{ supabase }, lang, query] = await Promise.all([requireStaff(), getLang(), searchParams]);
  const status = FMS_STATUSES.includes(query.status as FmsStatus) ? query.status as FmsStatus : "all";
  let bookingsQuery = supabase.from("fms_bookings").select("id, created_at, full_name, email, starts_at, duration_min, visitor_timezone, preferred_language, status, admin_note").order("starts_at");
  if (status !== "all") bookingsQuery = bookingsQuery.eq("status", status);
  async function loadBookings() {
    const rows: FmsBooking[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await bookingsQuery.range(offset, offset + 999).returns<FmsBooking[]>();
      if (error) throw new Error("FMS bookings unavailable");
      rows.push(...data ?? []);
      if (!data || data.length < 1000) return rows;
    }
  }
  /**
   * Assessment requests that could hold a booking's prep answers (matched by
   * email + time in lib/prep.ts; there is no schema link). Staff session and
   * RLS as everywhere; when they cannot be read the chips simply don't show.
   */
  async function loadPrepRequests(rows: FmsBooking[]) {
    if (rows.length === 0) return [];
    const opens = Math.min(...rows.map((b) => Date.parse(b.created_at))) - PREP_WINDOW_BEFORE_MS;
    const closes = Math.max(...rows.map((b) => Date.parse(b.starts_at)));
    if (!Number.isFinite(opens) || !Number.isFinite(closes)) return [];
    const found: { id: string; email: string; created_at: string }[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from("assessment_requests").select("id, email, created_at")
        .gte("created_at", new Date(opens).toISOString()).lte("created_at", new Date(closes).toISOString())
        .order("created_at").range(offset, offset + 999).returns<{ id: string; email: string; created_at: string }[]>();
      if (error) {
        console.error("FMS prep requests", error);
        return [];
      }
      found.push(...data ?? []);
      if (!data || data.length < 1000) return found;
    }
  }
  const [bookings, settings] = await Promise.all([
    loadBookings(),
    supabase.from("coach_settings").select(FMS_SETTINGS_COLUMNS).eq("singleton", true).single<FmsSettings>(),
  ]);
  if (settings.error || !settings.data) throw new Error("FMS data unavailable");
  const prepRequests = await loadPrepRequests(bookings);
  const prepRequestIds = Object.fromEntries(bookings.map((b) => [b.id, findPrepRequest(b, prepRequests)?.id ?? null]));
  const now = new Date().getTime();
  const sorted = [...bookings].sort((a, b) => {
    const at = Date.parse(a.starts_at), bt = Date.parse(b.starts_at);
    if ((at >= now) !== (bt >= now)) return at >= now ? -1 : 1;
    return at >= now ? at - bt : bt - at;
  });
  return <div className="min-h-screen"><AdminHeader /><main className="mx-auto max-w-6xl px-4 pb-14 pt-6 sm:px-8">
    <RequestsTabs active="calls" lang={lang} />
    <FmsManager key={status} lang={lang} bookings={sorted} settings={settings.data} status={status} prepRequestIds={prepRequestIds} />
  </main></div>;
}
