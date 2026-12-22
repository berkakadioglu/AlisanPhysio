"use server";

/**
 * What Alişan does about a pain report, or an exercise a client often leaves
 * out: seen, an answer, skip or change it for the month, put it back, and the
 * message the client reads. RLS and the triggers of migration 0025 decide who
 * may write what; nothing of a report is ever logged.
 */
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/admin-auth";
import { replacementRow, type Replacement } from "@/lib/adjustments";
import { sameExercise } from "@/lib/exercise-key";
import { findInProgram } from "@/lib/pain-desk-data";
import { reportedExercise } from "@/lib/pain-desk";
import { isUuid } from "@/lib/records";

export type DeskResult = { ok: boolean };

const TEXT_MAX = 2000;
const FAILED: DeskResult = { ok: false };
const text = (v: unknown): string | null => (typeof v === "string" ? v.trim().slice(0, TEXT_MAX) || null : null);

function done(): DeskResult {
  revalidatePath("/admin", "layout");
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

/** Opening a report: the client reads "seen by Alişan", the header and the bell count one less. */
export async function markReportSeen(id: string): Promise<DeskResult> {
  const { supabase, userId } = await requireStaff();
  if (!isUuid(id)) return FAILED;
  const { error } = await supabase.from("pain_reports").update({ seen_at: new Date().toISOString() }).eq("id", id).is("seen_at", null);
  if (error) return FAILED;
  await supabase.from("notifications").update({ read: true }).eq("user_id", userId).eq("dedupe_key", `pain:${id}`);
  return done();
}

/** An empty answer takes it back. */
export async function answerReport(input: { id: string; answer: string }): Promise<DeskResult> {
  const { supabase } = await requireStaff();
  if (!isUuid(input.id)) return FAILED;
  const { data, error } = await supabase.from("pain_reports").update({ answer: text(input.answer) }).eq("id", input.id).select("id");
  return error || !data?.length ? FAILED : done();
}

export interface AdjustInput {
  programId: string;
  /** As lib/exercise-key names it. */
  key: string;
  name: string;
  reportId: string | null;
}

async function checked(input: AdjustInput) {
  const { supabase } = await requireStaff();
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!isUuid(input.programId) || typeof input.key !== "string" || !input.key || input.key.length > 300 || !name || name.length > 300) return null;
  const exercise = reportedExercise({ key: input.key, name });
  // Only an exercise the program really has.
  const place = await findInProgram(supabase, input.programId, exercise, "en");
  if (!place) return null;
  const row = {
    program_id: input.programId,
    exercise_key: input.key,
    exercise_name: name,
    pain_report_id: isUuid(input.reportId) ? input.reportId : null,
  };
  return { supabase, place, row };
}

export async function skipExercise(input: AdjustInput): Promise<DeskResult> {
  const ok = await checked(input);
  if (!ok) return FAILED;
  const { error } = await ok.supabase.from("program_adjustments").insert({ ...ok.row, kind: "skip" });
  return error ? FAILED : done();
}

/** Do another one from the library instead. It keeps the sets and reps of the one it replaces. */
export async function changeExercise(input: AdjustInput & { libraryId: string }): Promise<DeskResult> {
  const ok = await checked(input);
  if (!ok || !isUuid(input.libraryId)) return FAILED;
  const { data: entry } = await ok.supabase
    .from("exercise_library")
    .select("id, name, youtube_url, default_instructions")
    .eq("id", input.libraryId)
    .maybeSingle<{ id: string; name: string; youtube_url: string | null; default_instructions: string | null }>();
  if (!entry || sameExercise({ key: input.key, name: input.name }, { name: entry.name, libraryId: entry.id })) return FAILED;
  const { shown } = ok.place;
  const replacement: Replacement = {
    libraryId: entry.id,
    name: entry.name,
    videoUrl: entry.youtube_url,
    instructions: entry.default_instructions,
    sets: shown.sets,
    reps: shown.reps,
  };
  const { error } = await ok.supabase.from("program_adjustments").insert({ ...ok.row, kind: "change", replacement: replacementRow(replacement) });
  return error ? FAILED : done();
}

/** The exercise is back the way it stands in the program, and the message is gone from the chat. */
export async function putBackExercise(id: string): Promise<DeskResult> {
  const { supabase, userId } = await requireStaff();
  if (!isUuid(id)) return FAILED;
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("program_adjustments")
    .update({ taken_back_at: now, taken_back_by: userId, updated_at: now })
    .eq("id", id)
    .is("taken_back_at", null)
    .select("id");
  return error || !data?.length ? FAILED : done();
}

/** His own words instead of the usual sentence; empty = the usual one again. */
export async function saveAdjustmentMessage(input: { id: string; message: string }): Promise<DeskResult> {
  const { supabase } = await requireStaff();
  if (!isUuid(input.id)) return FAILED;
  const { data, error } = await supabase
    .from("program_adjustments")
    .update({ message: text(input.message), updated_at: new Date().toISOString() })
    .eq("id", input.id)
    .is("taken_back_at", null)
    .select("id");
  return error || !data?.length ? FAILED : done();
}

export interface LibraryChoice {
  id: string;
  name: string;
  youtubeUrl: string | null;
}

/** The whole library, read when he taps "Change exercise". */
export async function loadLibraryChoices(): Promise<LibraryChoice[] | null> {
  const { supabase } = await requireStaff();
  const { data, error } = await supabase
    .from("exercise_library")
    .select("id, name, youtube_url")
    .order("name")
    .returns<{ id: string; name: string; youtube_url: string | null }[]>();
  return error ? null : data.map((e) => ({ id: e.id, name: e.name, youtubeUrl: e.youtube_url }));
}
