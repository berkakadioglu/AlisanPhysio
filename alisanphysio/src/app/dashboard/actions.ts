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
import { isValidTimeZone } from "@/lib/scheduling";
import { createClient } from "@/lib/supabase/server";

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

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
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

/** The language follows the person to every device, and this browser before signing in. */
export async function setOwnLanguage(next: Lang): Promise<void> {
  if (!isLang(next)) return;
  const { supabase, userId } = await requireUser();
  (await cookies()).set(LANG_COOKIE, next, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  await supabase.from("profiles").update({ language: next }).eq("id", userId);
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
