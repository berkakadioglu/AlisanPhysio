/** Usernames as staff read them, with the staff member's own session. Tolerates a database without migration 0024. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { freeUsername, isUsername } from "@/lib/username";

/** Null: no such client, a staff account, or 0024 has not run. */
export async function loadUsername(supabase: SupabaseClient, clientId: string): Promise<string | null> {
  const { data } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", clientId)
    .eq("role", "client")
    .maybeSingle<{ username: string | null }>();
  return data?.username ?? null;
}

export type UsernameCheck =
  | { state: "free" }
  | { state: "taken"; suggestion: string }
  | { state: "invalid" }
  /** 0024 has not run: clients sign in with their email. */
  | { state: "unavailable" };

/** Whether a client can have a username; a taken one comes with the next free one. */
export async function checkUsernameFor(supabase: SupabaseClient, username: string, clientId?: string): Promise<UsernameCheck> {
  if (!isUsername(username)) return { state: "invalid" };
  // "berka-kadioglu-2" looks for its neighbours from "berka-kadioglu" on.
  const base = username.replace(/-\d+$/, "");
  const { data, error } = await supabase
    .from("profiles")
    .select("id, username")
    .like("username", `${base}%`)
    .returns<{ id: string; username: string }[]>();
  if (error || !data) return { state: "unavailable" };
  const taken = new Set(data.filter((row) => row.id !== clientId).map((row) => row.username));
  return taken.has(username) ? { state: "taken", suggestion: freeUsername(base, (name) => taken.has(name)) } : { state: "free" };
}
