/**
 * Signing in with a username or an email. Everything that could tell a
 * stranger whether a name exists is the same for both answers: the words, the
 * counting and the time. The parts that talk to the database come in as
 * functions (src/lib/sign-in-server.ts), so all of this is tested without one.
 */
import { isUsername, usernameFromName } from "@/lib/username";

export type SignInFailure = "wrong" | "wait" | "down";

export interface SignInParts<User> {
  /** The account's email, or null for a name nobody has. */
  emailFor(username: string): Promise<string | null>;
  /** Counts a try before the password is checked: its id, "wait", or null when nothing is counted. */
  beginTry(key: string): Promise<number | "wait" | null>;
  /** Takes a try back: the password was right, or was never checked. */
  forgetTry(id: number): Promise<void>;
  checkPassword(email: string, password: string): Promise<{ user: User } | { failed: SignInFailure }>;
  /** What a typed email is counted as: never the address itself. */
  emailKey(email: string): string;
  sleep(ms: number): Promise<void>;
  now(): number;
}

/** Every "no" takes at least this long, so its speed says nothing. */
export const SLOWEST_NO_MS = 1500;
/** Nobody has this address: an unknown name goes the same way as a known one. */
const NOBODY = "nobody@client.invalid";

export async function trySignIn<User>(
  input: { identifier: unknown; password: unknown },
  parts: SignInParts<User>,
): Promise<{ ok: true; user: User } | { ok: false; reason: SignInFailure }> {
  const started = parts.now();
  const no = async (reason: SignInFailure) => {
    await parts.sleep(Math.max(0, SLOWEST_NO_MS - (parts.now() - started)));
    return { ok: false as const, reason };
  };

  const typed = typeof input.identifier === "string" ? input.identifier.trim().slice(0, 200) : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (!typed || !password.trim() || password.length > 200) return no("wrong");

  const isEmail = typed.includes("@");
  // "Berka Kadıoğlu" is a fine answer to "Username".
  const username = isEmail ? null : usernameFromName(typed);

  const tried = await parts.beginTry(isEmail ? parts.emailKey(typed.toLowerCase()) : username || "-");
  if (tried === "wait") return no("wait");

  const email = isEmail ? typed.toLowerCase() : isUsername(username) ? await parts.emailFor(username) : null;
  let result = await parts.checkPassword(email ?? NOBODY, password);
  // Copying from a chat or a phone's keyboard likes to add a space.
  if ("failed" in result && result.failed === "wrong" && password !== password.trim()) {
    result = await parts.checkPassword(email ?? NOBODY, password.trim());
  }
  if ("user" in result && email) {
    if (tried !== null) await parts.forgetTry(tried);
    return { ok: true, user: result.user };
  }
  const reason = "failed" in result ? result.failed : "wrong";
  // The service did not answer, or was too busy to look: nobody's wrong password.
  if (reason !== "wrong" && tried !== null) await parts.forgetTry(tried);
  return no(reason);
}
