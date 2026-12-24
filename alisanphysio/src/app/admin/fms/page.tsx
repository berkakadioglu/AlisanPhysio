import type { Metadata } from "next";
import AdminHeader from "@/app/admin/admin-header";
import RequestsTabs from "@/app/admin/requests/requests-tabs";
import { requireStaff } from "@/lib/admin-auth";
import { pageTitle } from "@/lib/brand";
import { whereTheyAre, type Call } from "@/lib/calls";
import type { FmsSettings } from "@/lib/fms";
import { FMS_SETTINGS_COLUMNS } from "@/lib/fms-data";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { PREP_WINDOW_BEFORE_MS, findPrepRequest } from "@/lib/prep";
import Availability from "./availability";
import Calls from "./calls";
import styles from "./calls.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle(t(await getLang(), "requests.tabCalls")) };
}

/** The free calls: what is next, what was, and when Alişan is free. */
export default async function FmsAdminPage() {
  const [{ supabase }, lang] = await Promise.all([requireStaff(), getLang()]);
  async function loadBookings() {
    const rows: Call[] = [];
    for (let offset = 0; ; offset += 1000) {
      // Every column: before migration 0028 there is no invited_at to ask for.
      const { data, error } = await supabase.from("fms_bookings").select("*").order("starts_at").range(offset, offset + 999).returns<Call[]>();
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
  async function loadPrepRequests(rows: Call[]) {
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
  const loadedAt = new Date().getTime();
  return (
    <div className="min-h-screen">
      <AdminHeader />
      <main className="mx-auto max-w-6xl px-4 pb-14 pt-6 sm:px-7">
        <RequestsTabs active="calls" lang={lang} />
        <div className={styles.page}>
          <Calls
            lang={lang}
            calls={bookings.map((booking) => ({ ...booking, prep: findPrepRequest(booking, prepRequests)?.id ?? null, where: whereTheyAre(booking, settings.data.timezone, lang) }))}
            zone={settings.data.timezone}
            loadedAt={loadedAt}
          />
          <Availability lang={lang} settings={settings.data} loadedAt={loadedAt} />
        </div>
      </main>
    </div>
  );
}
