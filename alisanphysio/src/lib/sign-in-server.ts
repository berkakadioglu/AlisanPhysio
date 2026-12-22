/** The database side of src/lib/sign-in.ts. Server only: it uses the service key. */
import { createHmac } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { SignInParts } from "@/lib/sign-in";

/** Names an address or an email without storing it: only this server can make the same one again. */
export function keyedHash(value: string): string {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update(value).digest("base64url").slice(0, 32);
}

/** What a typed email is counted as: never the address itself. */
export const emailKey = (email: string): string => `email:${keyedHash(email.toLowerCase())}`;

export function signInParts({
  session,
  admin,
  address,
}: {
  /** The visitor's own client: signing in with it writes the cookies. */
  session: SupabaseClient;
  /** The service client: finds a username's email and counts the tries. */
  admin: SupabaseClient;
  /** The visitor's network address. */
  address: string;
}): SignInParts<User> {
  return {
    async emailFor(username) {
      const { data } = await admin.from("profiles").select("id").eq("username", username).maybeSingle<{ id: string }>();
      // Before migration 0024 there is no such column: email still works.
      if (!data) return null;
      const { data: account } = await admin.auth.admin.getUserById(data.id);
      return account?.user?.email ?? null;
    },
    async beginTry(key) {
      const { data, error } = await admin.rpc("begin_sign_in_try", { p_username: key, p_address_hash: keyedHash(address) });
      // Nothing to count with yet (0024), or no answer: signing in still works.
      if (error) return null;
      return typeof data === "number" ? data : "wait";
    },
    async forgetTry(id) {
      await admin.from("sign_in_tries").delete().eq("id", id);
    },
    async checkPassword(email, password) {
      const { data, error } = await session.auth.signInWithPassword({ email, password });
      if (data?.user && !error) return { user: data.user };
      if (error?.status === 429) return { failed: "wait" };
      return { failed: error?.status === 400 || error?.status === 401 || error?.status === 422 ? "wrong" : "down" };
    },
    emailKey,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  };
}
