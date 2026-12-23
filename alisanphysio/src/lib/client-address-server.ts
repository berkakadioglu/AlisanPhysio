/** Where a client's address leads the person who opened it. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClientAddress } from "@/lib/client-address";
import { clientViewBase, DASHBOARD_BASE } from "@/lib/client-view";
import { thisMonthISO } from "@/lib/month";
import { programOfMonth } from "@/lib/month-programs";
import { loadMonthPrograms } from "@/lib/month-programs-data";
import type { Viewer } from "@/lib/viewer";

export type AddressTarget =
  | { kind: "sign-in" }
  | { kind: "go"; path: string }
  /** Signed in, but not as this person: said the same way for a name nobody has. */
  | { kind: "other"; name: string }
  | { kind: "not-found" };

type Profile = { id: string; full_name: string | null; timezone: string | null };

/** The page of one month under a root, or the root itself (this month, or no such month). */
async function monthPath(supabase: SupabaseClient, client: Profile, base: string, monthStart: string | null, now: Date) {
  if (!monthStart || monthStart === thisMonthISO(now, client.timezone)) return base;
  const program = programOfMonth(await loadMonthPrograms(supabase, client.id, monthStart).catch(() => []), monthStart);
  return program ? `${base}/${program.id}` : base;
}

/**
 * Read with the visitor's own session, so RLS decides what they can find: a
 * client only ever finds themselves. Without a session nothing is looked up.
 * Before migration 0024 no address belongs to anybody.
 */
export async function resolveClientAddress(
  supabase: SupabaseClient,
  viewer: Viewer | null,
  address: ClientAddress,
  now: Date,
): Promise<AddressTarget> {
  if (!viewer) return { kind: "sign-in" };
  const staff = viewer.role === "admin" || viewer.role === "manager";
  const find = supabase.from("profiles").select("id, full_name, timezone").eq("username", address.username).eq("role", "client");
  const { data: client } = await (staff ? find : find.eq("id", viewer.userId)).maybeSingle<Profile>();
  const monthStart = address.month?.monthStart ?? null;
  if (client) {
    return { kind: "go", path: await monthPath(supabase, client, staff ? clientViewBase(client.id) : DASHBOARD_BASE, monthStart, now) };
  }
  if (staff) return { kind: "not-found" };
  const { data: own } = await supabase.from("profiles").select("full_name").eq("id", viewer.userId).maybeSingle<{ full_name: string | null }>();
  return { kind: "other", name: own?.full_name?.trim() ?? "" };
}
