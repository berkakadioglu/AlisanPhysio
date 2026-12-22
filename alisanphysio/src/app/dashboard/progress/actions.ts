"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import type { SupabaseClient } from "@supabase/supabase-js";

type ActionResult = { ok: true } | { ok: false; error: string };

/**
 * Every action here runs as the SIGNED-IN CLIENT using their own Supabase
 * session — never the service role. Row Level Security guarantees a client can
 * only ever read/write their OWN profile and measurements, so we
 * scope writes by the authenticated user id and let RLS enforce the rest.
 */
async function requireUser(): Promise<{ supabase: SupabaseClient; userId: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, userId: user.id };
}

/** Parse a free-text number field into a positive number or null (blank). */
function parseNum(v: string | null | undefined): number | null {
  if (v == null) return null;
  const s = String(v).trim().replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN as unknown as number;
}

/** The client's own standing height; empty takes it away. */
export async function saveHeight(input: { height: string }): Promise<ActionResult> {
  const { supabase, userId } = await requireUser();
  const lang = await getLang();
  const height = parseNum(input.height);
  if (Number.isNaN(height) || (height !== null && (height < 50 || height > 260))) {
    return { ok: false, error: t(lang, "err.heightRange") };
  }
  const { error } = await supabase.from("profiles").update({ height_cm: height }).eq("id", userId);
  if (error) {
    console.error("[progress] height not saved", error);
    return { ok: false, error: t(lang, "account.failed") };
  }
  revalidatePath("/dashboard/progress");
  return { ok: true };
}

/** Add a measurement for the signed-in client. */
export async function addMeasurement(input: {
  measuredOn: string;
  weight: string;
  waist: string;
  hip: string;
  arm: string;
  chest: string;
}): Promise<ActionResult> {
  const { supabase, userId } = await requireUser();
  const lang = await getLang();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.measuredOn)) {
    return { ok: false, error: t(lang, "err.measurementDate") };
  }
  const nums = {
    weight_kg: parseNum(input.weight),
    waist_cm: parseNum(input.waist),
    hip_cm: parseNum(input.hip),
    arm_cm: parseNum(input.arm),
    chest_cm: parseNum(input.chest),
  };
  if (Object.values(nums).some((n) => n !== null && !(n > 0 && n <= 500))) {
    return { ok: false, error: t(lang, "err.numberRange") };
  }
  // Weight is the one required field; the circumferences are optional.
  if (nums.weight_kg == null) {
    return { ok: false, error: t(lang, "err.weightRequired") };
  }

  const { error } = await supabase.from("measurements").insert({
    client_id: userId,
    measured_on: input.measuredOn,
    ...nums,
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/dashboard/progress");
  return { ok: true };
}

/**
 * Delete one of the signed-in user's own measurements. Scoped to their id as
 * well as by RLS, and checked by the returned row: a delete that matches
 * nothing (already removed, or not theirs) is reported, never shown as done.
 */
export async function deleteMeasurement(input: { id: string }): Promise<ActionResult> {
  const { supabase, userId } = await requireUser();
  const lang = await getLang();
  const { data, error } = await supabase
    .from("measurements")
    .delete()
    .eq("id", input.id)
    .eq("client_id", userId)
    .select("id");
  if (error || !data?.length) {
    if (error) console.error("[progress] measurement delete failed", error);
    return { ok: false, error: t(lang, "err.measurementDelete") };
  }
  revalidatePath("/dashboard/progress");
  return { ok: true };
}
