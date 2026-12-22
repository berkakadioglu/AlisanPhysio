"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireStaff } from "@/lib/admin-auth";
import { isProgramId } from "@/lib/catalog-programs";
import { checkUsernameFor, loadUsername, type UsernameCheck } from "@/lib/client-username";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLang, t, type Lang } from "@/lib/i18n";
import { membershipUpdateFields } from "@/lib/membership";
import { isMonthStart } from "@/lib/month";
import { getLang } from "@/lib/i18n-server";
import { readyPassword } from "@/lib/ready-password";
import { emailKey } from "@/lib/sign-in-server";
import type { Role } from "@/lib/types";

const ROLES: Role[] = ["admin", "manager", "client"];

interface ExerciseInput {
  name: string;
  sets: number | null;
  reps: string | null;
  instructions: string | null;
  media_url: string | null;
  library_id: string | null;
  /** Custom exercise the admin wants to persist to the library for reuse. */
  saveToLibrary?: boolean;
}

interface DayInput {
  title: string; // "" for an untitled/flat day
  /** Name of the saved day this day was copied from (origin line only). */
  sourceTemplateLabel?: string | null;
  /** The saved day this day was inserted from or saved as (for "Update saved day" only). */
  sourceTemplateId?: string | null;
  exercises: ExerciseInput[];
}

interface SaveProgramInput {
  id?: string; // present when editing
  kind: "client" | "catalog";
  clientId: string | null;
  title: string;
  monthStartDate: string | null;
  notes: string;
  days: DayInput[];
}

type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : T))
  | { ok: false; error: string };

/**
 * Create a client account. This is the ONE operation that needs the
 * service-role client (creating a Supabase Auth user). The service key never
 * leaves the server. Caller is re-verified as an admin first.
 */
export async function createClientAccount(input: {
  fullName: string;
  email: string;
  password: string;
  language?: string;
  /** Left out before migration 0024: the client signs in with the email. */
  username?: string;
}): Promise<ActionResult<{ clientId: string; username: string | null }>> {
  const { supabase } = await requireStaff();
  const lang = await getLang();

  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password.trim();
  const language: Lang = isLang(input.language) ? input.language : "en";

  if (!fullName) return { ok: false, error: t(lang, "err.enterName") };
  if (!email) return { ok: false, error: t(lang, "err.enterEmail") };
  if (password.length < 8)
    return { ok: false, error: t(lang, "err.passwordShort") };
  if (input.username !== undefined) {
    // Before the account exists: afterwards a taken name would leave a half-made one.
    const { state } = await checkUsernameFor(supabase, input.username);
    if (state === "invalid") return { ok: false, error: t(lang, "err.usernameInvalid") };
    if (state === "taken") return { ok: false, error: t(lang, "err.usernameTaken") };
  }

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true, // no inbox needed — they can log in immediately
    user_metadata: { full_name: fullName },
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("already") || msg.includes("registered")) {
      return { ok: false, error: t(lang, "err.emailTaken") };
    }
    return { ok: false, error: error.message };
  }

  const clientId = data.user.id;
  await supabase.from("profiles").update({ language }).eq("id", clientId);
  // The database already made one from the name. Should the chosen one have been
  // taken in this very second, that one stays, and the messages show it.
  if (input.username !== undefined) await supabase.from("profiles").update({ username: input.username }).eq("id", clientId);
  const username = await loadUsername(supabase, clientId);

  revalidatePath("/admin");
  return { ok: true, clientId, username };
}

/** For the username field while typing: free, taken (with the next free one) or not possible. */
export async function checkUsername(input: { username: string; clientId?: string }): Promise<UsernameCheck> {
  const { supabase } = await requireStaff();
  return checkUsernameFor(supabase, String(input?.username ?? ""), input?.clientId);
}

/** "kettlebell-maple-427", made on the server. */
export async function newReadyPassword(): Promise<string> {
  await requireStaff();
  return readyPassword();
}

/** One RPC transaction replaces the programme, including optional library inserts. */
export async function saveProgram(input: SaveProgramInput): Promise<ActionResult<{ programId: string }>> {
  const { supabase } = await requireStaff();
  const lang = await getLang();
  if (!input.title.trim() || input.title.length > 300) return { ok: false, error: t(lang, "err.giveTitle") };
  if (input.kind === "client" && (!input.clientId || !isMonthStart(input.monthStartDate)))
    return { ok: false, error: t(lang, "err.pickDate") };
  if (input.kind === "catalog" && (input.clientId !== null || input.monthStartDate !== null))
    return { ok: false, error: t(lang, "err.programShape") };
  // `source_template_label` is informational text (0021 stores it; older RPCs
  // ignore unknown keys), so it is trimmed and capped, never trusted as a link.
  // `source_template_id` is only ever used to offer "Update saved day": a value
  // that is not a uuid is dropped here, and save_program drops an unknown one.
  const days = input.days.map((day) => ({
    title: day.title.trim(),
    source_template_label: day.sourceTemplateLabel?.trim().slice(0, 200) || null,
    source_template_id: isProgramId(day.sourceTemplateId) ? day.sourceTemplateId : null,
    exercises: day.exercises.filter((ex) => ex.name.trim()).map((ex) => ({ ...ex, name: ex.name.trim() })),
  })).filter((day) => day.title || day.exercises.length);
  if (days.some((day) => day.exercises.some((ex) => ex.sets !== null && (!Number.isInteger(ex.sets) || ex.sets < 0))))
    return { ok: false, error: t(lang, "err.programSets") };
  const { data, error } = await supabase.rpc("save_program", {
    p_id: input.id ?? null, p_kind: input.kind, p_client_id: input.clientId,
    p_month_start_date: input.monthStartDate, p_title: input.title, p_notes: input.notes, p_days: days,
  });
  if (error) {
    const key = error.code === "23505" ? "err.programMonthTaken"
      : error.message.includes("program_reviewed_month_locked") ? "err.programMonthLocked"
      : error.code === "23514" ? "err.programShape" : "err.programSave";
    return { ok: false, error: t(lang, key) };
  }
  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin");
  revalidatePath("/admin/programs");
  if (input.clientId) revalidatePath(`/admin/clients/${input.clientId}`);
  else revalidatePath(`/admin/programs/${data}/edit`);
  return { ok: true, programId: data as string };
}

/** Delete a program (days + exercises cascade). */
export async function deleteProgram(input: {
  programId: string;
  clientId: string | null;
}): Promise<ActionResult> {
  const { supabase } = await requireStaff();

  const { error } = await supabase
    .from("programs")
    .delete()
    .eq("id", input.programId);
  if (error) return { ok: false, error: error.message };

  if (input.clientId) revalidatePath(`/admin/clients/${input.clientId}`);
  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin");
  return { ok: true };
}

/**
 * Set a new password for a client. Needs the service-role admin client
 * (updating an auth user), which stays server-only. Caller is re-verified as
 * an admin first.
 */
export async function resetClientPassword(input: {
  clientId: string;
  password: string;
}): Promise<ActionResult> {
  const { supabase } = await requireStaff();
  const lang = await getLang();

  const password = input.password.trim();
  if (password.length < 8) {
    return { ok: false, error: t(lang, "err.passwordShort") };
  }

  const admin = createAdminClient();
  const { data: updated, error } = await admin.auth.admin.updateUserById(input.clientId, { password });
  if (error) return { ok: false, error: error.message };
  // Whoever ran out of tries, by name or by email, starts fresh with the new password.
  const username = await loadUsername(supabase, input.clientId);
  const email = updated.user?.email;
  const keys = [username, email && emailKey(email)].filter((key) => typeof key === "string");
  if (keys.length) await admin.from("sign_in_tries").delete().in("username", keys);

  return { ok: true };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Update a client's name, email, language and height.
 * Changing the auth email needs the service-role admin client (server-only);
 * the profile fields go through the admin's own session (RLS *_admin_all).
 * Never touches role. Membership is optional and hidden from the UI: when the
 * input carries no membership fields, the update leaves membership and
 * membership_end_date untouched (see membershipUpdateFields). Membership
 * writes stay admin-only in SQL (profiles guard trigger, migration 0006).
 */
export async function updateClient(input: {
  clientId: string;
  fullName: string;
  email: string;
  language?: string;
  height?: string;
  membership?: string | null;
  membershipEndDate?: string | null;
  /** Only when it changes: links that were sent before stop working. */
  username?: string;
}): Promise<ActionResult> {
  const { supabase } = await requireStaff();
  const lang = await getLang();

  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const language: Lang = isLang(input.language) ? input.language : "en";
  if (!EMAIL_RE.test(email)) {
    return { ok: false, error: t(lang, "err.emailInvalid") };
  }

  // Height: blank → null; otherwise a number in a sane range.
  const heightRaw = (input.height ?? "").trim().replace(",", ".");
  let height: number | null = null;
  if (heightRaw !== "") {
    const n = Number(heightRaw);
    if (!Number.isFinite(n) || n < 50 || n > 260) {
      return { ok: false, error: t(lang, "err.heightRange") };
    }
    height = n;
  }

  // Membership: written only when the caller sends it (the UI never does).
  const membershipFields = membershipUpdateFields(input);
  if (!membershipFields) {
    return { ok: false, error: t(lang, "err.endDate") };
  }

  if (input.username !== undefined) {
    const { state } = await checkUsernameFor(supabase, input.username, input.clientId);
    if (state === "invalid") return { ok: false, error: t(lang, "err.usernameInvalid") };
    if (state === "taken") return { ok: false, error: t(lang, "err.usernameTaken") };
  }

  // Email lives in the auth schema → service-role, server-only.
  const admin = createAdminClient();
  const { error: emailErr } = await admin.auth.admin.updateUserById(
    input.clientId,
    { email, email_confirm: true },
  );
  if (emailErr) {
    const msg = emailErr.message.toLowerCase();
    if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
      return { ok: false, error: t(lang, "err.emailInUse") };
    }
    return { ok: false, error: emailErr.message };
  }

  // Profile fields via the admin's own session (RLS *_admin_all authorizes it).
  const { error: profileErr } = await supabase
    .from("profiles")
    .update({
      full_name: fullName || null,
      language,
      height_cm: height,
      ...membershipFields,
      ...(input.username !== undefined && { username: input.username }),
    })
    .eq("id", input.clientId);
  if (profileErr) return { ok: false, error: profileErr.code === "23505" ? t(lang, "err.usernameTaken") : profileErr.message };

  revalidatePath("/admin");
  revalidatePath(`/admin/clients/${input.clientId}`);
  revalidatePath(`/admin/clients/${input.clientId}/data`);
  return { ok: true };
}

/**
 * Permanently delete a CLIENT and everything they own. Deleting the Supabase
 * Auth user cascades to profiles → programs/measurements/complaints (and their
 * children) via on-delete-cascade FKs. Needs the service-role admin client
 * (server-only). Admin-gated, and scoped to role='client' so this client-facing
 * action can never delete an admin/manager account.
 */
export async function deleteClient(input: {
  clientId: string;
}): Promise<ActionResult> {
  const { supabase } = await requireAdmin();
  const lang = await getLang();

  // Verify the target is a client before touching the service-role API.
  const { data: target } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", input.clientId)
    .maybeSingle<{ role: string }>();
  if (!target || target.role !== "client") {
    return { ok: false, error: t(lang, "err.notAClient") };
  }

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(input.clientId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/admin");
  return { ok: true };
}

/**
 * Assign a role (admin / manager / client) to a user. ADMIN ONLY — the one
 * thing a manager must never do. Enforced here by requireAdmin AND at the DB
 * level by the profiles guard trigger (only is_admin() may change role).
 * Refuses to change the caller's OWN role, to avoid an accidental self-lockout.
 */
export async function assignRole(input: {
  userId: string;
  role: string;
}): Promise<ActionResult> {
  const { supabase, userId } = await requireAdmin();
  const lang = await getLang();

  if (!ROLES.includes(input.role as Role)) {
    return { ok: false, error: t(lang, "err.invalidRole") };
  }
  if (input.userId === userId) {
    return { ok: false, error: t(lang, "err.cantChangeOwnRole") };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ role: input.role })
    .eq("id", input.userId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/admin");
  revalidatePath(`/admin/clients/${input.userId}`);
  revalidatePath(`/admin/clients/${input.userId}/data`);
  return { ok: true };
}

/**
 * Staff manual notification — "your program is ready" etc. Inserted for the
 * target user via the staff session (notifications_insert_staff RLS). Staff-gated.
 */
export async function sendNotification(input: {
  userId: string;
  title: string;
  body: string;
}): Promise<ActionResult> {
  const { supabase } = await requireStaff();
  const lang = await getLang();

  const title = input.title.trim();
  if (!title) return { ok: false, error: t(lang, "err.notifTitle") };

  const { error } = await supabase.from("notifications").insert({
    user_id: input.userId,
    type: "manual",
    title,
    body: input.body.trim() || null,
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath(`/admin/clients/${input.userId}`);
  return { ok: true };
}
