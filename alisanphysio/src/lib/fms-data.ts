import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateFmsSlots, type FmsSettings, type FmsBooking, type FmsSlot } from "@/lib/fms";
export const FMS_SETTINGS_COLUMNS = "timezone, fms_enabled, fms_days, fms_window_start, fms_window_end, fms_slot_min, fms_min_notice_hours, fms_horizon_days";

type Taken = Pick<FmsBooking, "id" | "starts_at" | "duration_min">;

/** Service access, for the server only: the settings, and what is booked in their horizon. */
async function loadBooked(now: Date): Promise<{ settings: FmsSettings; booked: Taken[] }> {
  const admin = createAdminClient();
  const { data: settings, error } = await admin.from("coach_settings").select(FMS_SETTINGS_COLUMNS).eq("singleton", true).single<FmsSettings>();
  if (error || !settings) throw new Error("FMS settings unavailable");
  const booked: Taken[] = [];
  // Avoid Supabase's default response cap hiding occupied slots in a large window.
  for (let offset = 0; ; offset += 1000) {
    const { data, error: bookingError } = await admin.from("fms_bookings").select("id, starts_at, duration_min")
      .eq("status", "booked").gte("starts_at", new Date(now.getTime() - 180 * 60_000).toISOString())
      .lte("starts_at", new Date(now.getTime() + (settings.fms_horizon_days + 2) * 86_400_000).toISOString())
      .order("starts_at").range(offset, offset + 999).returns<Taken[]>();
    if (bookingError) throw new Error("FMS availability unavailable");
    booked.push(...data ?? []);
    if (!data || data.length < 1000) break;
  }
  return { settings, booked };
}

/** Public callers receive the times that are open, never whose the others are. */
export async function loadFmsAvailability(now = new Date()) {
  const { settings, booked } = await loadBooked(now);
  return { slots: generateFmsSlots(settings, booked, now), enabled: settings.fms_enabled, durationMin: settings.fms_slot_min };
}

/**
 * The same hours for Alişan himself, to move one of his calls to: without the
 * notice visitors have to give, also while no new calls are taken.
 */
export async function loadCoachSlots(moving: string, now = new Date()): Promise<FmsSlot[]> {
  const { settings, booked } = await loadBooked(now);
  return generateFmsSlots({ ...settings, fms_enabled: true, fms_min_notice_hours: 0 }, booked.filter((one) => one.id !== moving), now)
    .filter((slot) => !booked.some((one) => one.id === moving && Date.parse(one.starts_at) === Date.parse(slot.startsAt)));
}
