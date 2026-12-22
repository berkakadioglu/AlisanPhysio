"use server";

/**
 * What a signed-in person changes about their own account, with their own
 * session: never the service role. Every write names their id as well as
 * relying on RLS.
 */
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isLang, LANG_COOKIE, t, type Lang } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { safeNextPath } from "@/lib/next-path";
import { isValidTimeZone } from "@/lib/scheduling";
import { createClient } from "@/lib/supabase/server";
import type { Notification } from "@/lib/types";

type ActionResult = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, userId: user.id };
}

/** Signs out on this device only: the phone stays signed in when the tablet signs out. */
export async function signOut(form?: FormData) {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect(safeNextPath(form?.get("next")) ?? "/login");
}

export async function changeOwnPassword(input: { password: string }): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const lang = await getLang();
  if (typeof input?.password !== "string" || input.password.length < 8) {
    return { ok: false, error: t(lang, "err.passwordShort") };
  }
  const { error } = await supabase.auth.updateUser({ password: input.password });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** The language follows a signed-in person to every device, and this browser before signing in. */
export async function chooseLanguage(next: Lang): Promise<void> {
  if (!isLang(next)) return;
  (await cookies()).set(LANG_COOKIE, next, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await supabase.from("profiles").update({ language: next }).eq("id", user.id);
}

/** The browser's time zone, saved once: a zone that is already there is never replaced. */
export async function saveTimeZone(timeZone: string): Promise<void> {
  if (typeof timeZone !== "string" || timeZone.length > 64 || !isValidTimeZone(timeZone)) return;
  const { supabase, userId } = await requireUser();
  await supabase.from("profiles").update({ timezone: timeZone }).eq("id", userId).is("timezone", null);
}

/** Alişan's messages were on the screen. */
export async function markMessageRead(id: string): Promise<void> {
  if (typeof id !== "string" || !UUID.test(id)) return;
  const { supabase, userId } = await requireUser();
  await supabase.from("notifications").update({ read: true }).eq("id", id).eq("user_id", userId);
}

/** The bell in the staff's header: their own newest notifications. */
export async function loadOwnNotifications(): Promise<Notification[]> {
  const { supabase, userId } = await requireUser();
  const { data } = await supabase
    .from("notifications")
    // Everything: `params` only exists since migration 0025.
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(30)
    .returns<Notification[]>();
  return data ?? [];
}

export async function markNotificationsRead(ids: string[]): Promise<void> {
  if (!Array.isArray(ids)) return;
  const known = ids.filter((id) => typeof id === "string" && UUID.test(id)).slice(0, 100);
  if (known.length === 0) return;
  const { supabase, userId } = await requireUser();
  await supabase.from("notifications").update({ read: true }).eq("user_id", userId).in("id", known);
}
