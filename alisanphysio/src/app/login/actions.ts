"use server";

import { cookies, headers } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { isLang, LANG_COOKIE } from "@/lib/i18n";
import { safeNextPath } from "@/lib/next-path";
import { portalPathForRole } from "@/lib/route-access";
import { trySignIn, type SignInFailure } from "@/lib/sign-in";
import { signInParts } from "@/lib/sign-in-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/** Why it did not work; null before the first try. */
export type SignInState = { failed: SignInFailure } | null;

/**
 * Signs in on the server, so the session's cookies come from the server and
 * last. Fields: identifier (username or email), password, next.
 */
export async function signIn(_before: SignInState, form: FormData): Promise<SignInState> {
  const supabase = await createClient();
  const requestHeaders = await headers();
  const address = requestHeaders.get("x-forwarded-for")?.split(",")[0].trim() || requestHeaders.get("x-real-ip") || "unknown";

  const result = await trySignIn(
    { identifier: form.get("identifier"), password: form.get("password") },
    signInParts({ session: supabase, admin: createAdminClient(), address }),
  );
  if (!result.ok) return { failed: result.reason };

  const { data: profile } = await supabase
    .from("profiles")
    .select("language, role")
    .eq("id", result.user.id)
    .maybeSingle<{ language: string | null; role: string | null }>();
  if (isLang(profile?.language)) {
    (await cookies()).set(LANG_COOKIE, profile.language, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  }
  redirect(safeNextPath(form.get("next")) ?? portalPathForRole(profile?.role, true), RedirectType.replace);
}
