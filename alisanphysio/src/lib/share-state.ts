import type { SupabaseClient } from "@supabase/supabase-js";
import { isShareToken, shareOrigin, shareUrl } from "@/lib/share-link";

/** A programme's private link as staff see it. */
export interface ShareState {
  /** False until migration 0023 has run (the columns don't exist yet). */
  available: boolean;
  token: string | null;
  enabled: boolean;
  /** The client's username when this is a client's month: it is sent as their own address (0024). */
  username?: string | null;
}

export const SHARE_UNAVAILABLE: ShareState = { available: false, token: null, enabled: false };

type Row = { id: string; share_token: string | null; share_enabled: boolean | null };

/** Postgres "undefined column" / PostgREST "column not found": 0023 has not run. */
const missingColumn = (code: string | undefined) => code === "42703" || code === "PGRST204";

/**
 * Share state for programmes, read with the caller's (staff) session, so RLS
 * applies as everywhere else. Tolerates a database without 0023 (and any read
 * failure): every programme is then `available: false` and the dialog says so.
 */
export async function loadShareStates(supabase: SupabaseClient, programIds: string[]): Promise<Map<string, ShareState>> {
  const out = new Map<string, ShareState>();
  if (programIds.length === 0) return out;
  let data: Row[] | null = null;
  let error: { code?: string; message?: string } | null = null;
  try {
    ({ data, error } = await supabase
      .from("programs")
      .select("id, share_token, share_enabled")
      .in("id", programIds)
      .returns<Row[]>());
  } catch (err) {
    // A failed read never breaks the page or a PDF export: no link, nothing printed.
    error = { message: err instanceof Error ? err.message : String(err) };
  }
  if (error) {
    if (!missingColumn(error.code)) console.error("[share] loading share state failed", error.code, error.message);
    for (const id of programIds) out.set(id, SHARE_UNAVAILABLE);
    return out;
  }
  for (const row of data ?? []) {
    out.set(row.id, { available: true, token: row.share_token, enabled: Boolean(row.share_enabled) });
  }
  return out;
}

export async function loadShareState(supabase: SupabaseClient, programId: string): Promise<ShareState> {
  return (await loadShareStates(supabase, [programId])).get(programId) ?? SHARE_UNAVAILABLE;
}

/** The link printed on PDFs: only for a switched-on link with a valid token. */
export function enabledShareUrl(state: ShareState | null | undefined, requestOrigin?: string): string | null {
  return state?.available && state.enabled && isShareToken(state.token)
    ? shareUrl(state.token, shareOrigin(requestOrigin))
    : null;
}
