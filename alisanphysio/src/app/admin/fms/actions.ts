"use server";
/** Alişan's free calls: the invitation, moving, cancelling, how it went, his note, and when he is free. */
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/admin-auth";
import { fmsSettingsProblem, type FmsProblem, type FmsSettings, type FmsSlot, type FmsStatus } from "@/lib/fms";
import { loadCoachSlots } from "@/lib/fms-data";
import { isMissing, isUuid } from "@/lib/records";

/** `taken`: somebody has that time. `error`: it did not work, nothing has changed. */
export type CallResult = { ok: true } | { ok: false; reason: "taken" | "error" };
const NOT_DONE: CallResult = { ok: false, reason: "error" };
const NOTE_MAX = 4000;
const TAKEN = "23505";

async function change(id: string, fields: Record<string, unknown>, from?: FmsStatus): Promise<CallResult> {
  const { supabase } = await requireStaff();
  if (!isUuid(id)) return NOT_DONE;
  let query = supabase.from("fms_bookings").update(fields).eq("id", id);
  if (from) query = query.eq("status", from);
  const { data, error } = await query.select("id").maybeSingle();
  // Before migration 0028 nothing remembers the invitation: the rest still counts.
  if (error && "invited_at" in fields && isMissing(error)) {
    const rest = Object.fromEntries(Object.entries(fields).filter(([key]) => key !== "invited_at"));
    return Object.keys(rest).length ? change(id, rest, from) : { ok: true };
  }
  if (error || !data) return { ok: false, reason: error?.code === TAKEN ? "taken" : "error" };
  revalidatePath("/admin", "layout");
  revalidatePath("/fms");
  return { ok: true };
}

export const markInvited = async (id: string, sent: boolean): Promise<CallResult> => change(id, { invited_at: sent ? new Date().toISOString() : null }, "booked");

/** Alişan's own free times for moving a call; the call itself does not stand in its own way. */
export async function freeTimes(id: string): Promise<FmsSlot[] | null> {
  await requireStaff();
  return isUuid(id) ? loadCoachSlots(id).catch(() => null) : null;
}

/** To one of his free times. The invitation that was sent says the old one, so it has to go out again. */
export async function moveCall(id: string, startsAt: string): Promise<CallResult> {
  await requireStaff();
  if (!isUuid(id) || typeof startsAt !== "string") return NOT_DONE;
  const slots = await loadCoachSlots(id).catch(() => null);
  if (!slots) return NOT_DONE;
  const slot = slots.find((one) => one.startsAt === startsAt);
  if (!slot) return { ok: false, reason: "taken" };
  return change(id, { starts_at: slot.startsAt, duration_min: slot.durationMin, invited_at: null }, "booked");
}

export const cancelCall = async (id: string): Promise<CallResult> => change(id, { status: "cancelled" }, "booked");

/** "Happened", "Didn't show up", or back to not said, also for one that was cancelled by mistake. */
export const answerCall = async (id: string, status: Exclude<FmsStatus, "cancelled">): Promise<CallResult> =>
  ["booked", "completed", "no_show"].includes(status) ? change(id, { status }) : NOT_DONE;

export const saveCallNote = async (id: string, note: string): Promise<CallResult> =>
  typeof note === "string" && note.length <= NOTE_MAX ? change(id, { admin_note: note.trim() || null }) : NOT_DONE;

/** Null once it is saved, else what is wrong with it. */
export async function updateFmsSettings(input: FmsSettings): Promise<FmsProblem | "error" | null> {
  const { supabase } = await requireStaff();
  const problem = fmsSettingsProblem(input);
  if (problem) return problem;
  // Explicit allowlist: the row also holds coach_id and old scheduling settings.
  const { data, error } = await supabase.from("coach_settings").update({
    timezone: input.timezone,
    fms_enabled: input.fms_enabled, fms_days: input.fms_days,
    fms_window_start: input.fms_window_start, fms_window_end: input.fms_window_end,
    fms_slot_min: input.fms_slot_min, fms_min_notice_hours: input.fms_min_notice_hours,
    fms_horizon_days: input.fms_horizon_days,
  }).eq("singleton", true).select("singleton").maybeSingle();
  if (error || !data) return "error";
  revalidatePath("/admin/fms");
  revalidatePath("/fms");
  return null;
}
