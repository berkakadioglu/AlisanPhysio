import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import type { Lang } from "@/lib/i18n";
import { isShareToken } from "@/lib/share-link";
import { parseSharedProgram, type SharedProgram } from "@/lib/shared-program";

/**
 * Server-side read of a private programme link. It uses the PUBLIC anon key
 * and the one function migration 0023 grants to anon,
 * `public.get_shared_program(token)` (SECURITY DEFINER, empty search_path):
 * the database decides what an enabled token may see (first name, month,
 * notes, days, exercises) and every table keeps its RLS. No service-role key
 * is involved in this public route. Unknown, disabled and rotated tokens, a
 * malformed token and a database without 0023 all come back as null.
 * Cached per request (generateMetadata and the page share one call).
 */
export const loadSharedProgram = cache(async (token: string, lang: Lang): Promise<SharedProgram | null> => {
  if (!isShareToken(token)) return null;
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.rpc("get_shared_program", { p_token: token });
  if (error) {
    // PGRST202: the function doesn't exist yet (0023 not run) — the link simply isn't shared.
    if (error.code !== "PGRST202") console.error("[share] get_shared_program failed", error.code, error.message);
    return null;
  }
  return parseSharedProgram(data, lang);
});
