"use server";

import { requireStaff } from "@/lib/admin-auth";
import { isProgramId } from "@/lib/catalog-programs";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { newShareToken } from "@/lib/share-token";

/** The link as the dialog shows it after a change. */
export type ShareResult =
  | { ok: true; token: string | null; enabled: boolean }
  | { ok: false; error: string; needsMigration?: boolean };

type Row = { share_token: string | null; share_enabled: boolean };

const missingColumn = (code: string | undefined) => code === "42703" || code === "PGRST204";

/**
 * Write the share columns of one programme with the STAFF session (RLS:
 * programs_staff_all), never the service role. `share_updated_at` records when
 * the link last changed. A new token is retried once on the (astronomically
 * unlikely) unique collision.
 */
async function writeShare(
  programId: string,
  values: (current: Row) => Partial<Row> | null,
): Promise<ShareResult> {
  const { supabase } = await requireStaff();
  const lang = await getLang();
  if (!isProgramId(programId)) return { ok: false, error: t(lang, "share.error") };

  const { data: current, error: readError } = await supabase
    .from("programs")
    .select("share_token, share_enabled")
    .eq("id", programId)
    .maybeSingle<Row>();
  if (readError) {
    return missingColumn(readError.code)
      ? { ok: false, error: t(lang, "share.needsMigration"), needsMigration: true }
      : { ok: false, error: t(lang, "share.error") };
  }
  if (!current) return { ok: false, error: t(lang, "share.error") };

  for (let attempt = 0; attempt < 2; attempt++) {
    const patch = values(current);
    if (!patch) return { ok: true, token: current.share_token, enabled: current.share_enabled };
    const { data, error } = await supabase
      .from("programs")
      .update({ ...patch, share_updated_at: new Date().toISOString() })
      .eq("id", programId)
      .select("share_token, share_enabled")
      .maybeSingle<Row>();
    if (error?.code === "23505" && attempt === 0) continue; // token collision: draw again
    if (error || !data) {
      console.error("[share] update failed", error?.code, error?.message);
      return { ok: false, error: t(lang, "share.error") };
    }
    return { ok: true, token: data.share_token, enabled: data.share_enabled };
  }
  return { ok: false, error: t(lang, "share.error") };
}

/**
 * Switch the private link on or off. The first time it is switched on, the
 * token is created; off keeps the token but the link stops working (it shows
 * "no longer shared"); on again brings the SAME link back.
 */
export async function setProgramShare(input: { programId: string; enabled: boolean }): Promise<ShareResult> {
  const enabled = input.enabled === true;
  return writeShare(input.programId, (current) => {
    if (current.share_enabled === enabled && (!enabled || current.share_token)) return null;
    if (enabled && !current.share_token) return { share_token: newShareToken(), share_enabled: true };
    return { share_enabled: enabled };
  });
}

/** "New link": a fresh token replaces the old one at once (the old link dies). */
export async function newProgramShareLink(input: { programId: string }): Promise<ShareResult> {
  return writeShare(input.programId, () => ({ share_token: newShareToken(), share_enabled: true }));
}
