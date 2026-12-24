/**
 * The private link page's data: the JSON `public.get_shared_program(token)`
 * returns (migrations 0023 and 0025), checked and turned into the programme view's
 * shape. The RPC is the only source and it is already minimal (first name,
 * month, notes, days, exercises); this module still treats it as untrusted.
 */
import { applyAdjustments, parseAdjustments } from "@/lib/adjustments";
import type { Lang } from "@/lib/i18n";
import { isMonthStart } from "@/lib/month";
import { viewDays, type RawViewExercise, type ViewDay } from "@/lib/programme-view";

export interface SharedProgram {
  kind: "client" | "catalog";
  title: string;
  /** YYYY-MM-01 for a client's month; null for a catalogue programme. */
  monthStart: string | null;
  notes: string | null;
  /** The client's first name (client programmes only). */
  firstName: string | null;
  days: ViewDay[];
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

function int(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isInteger(n) ? n : null;
}

function exercises(v: unknown): RawViewExercise[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((e): RawViewExercise[] => {
    if (!e || typeof e !== "object") return [];
    const row = e as Record<string, unknown>;
    const name = str(row.name)?.trim();
    if (!name) return [];
    return [{
      name,
      sets: int(row.sets),
      reps: str(row.reps),
      instructions: str(row.instructions),
      media_url: str(row.media_url),
      library_video_url: str(row.library_video_url),
      library_id: str(row.library_id),
    }];
  });
}

export function parseSharedProgram(json: unknown, lang: Lang): SharedProgram | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const raw = json as Record<string, unknown>;
  if ((raw.kind !== "client" && raw.kind !== "catalog") || typeof raw.title !== "string" || !Array.isArray(raw.days)) {
    return null;
  }
  const days: { title: string | null; daily?: boolean; exercises: RawViewExercise[] }[] = (raw.days as unknown[]).map((d) => {
    const day = d && typeof d === "object" ? (d as Record<string, unknown>) : {};
    return { title: str(day.title), daily: day.is_daily === true, exercises: exercises(day.exercises) };
  });
  const ungrouped = exercises(raw.ungrouped);
  if (ungrouped.length) days.push({ title: null, exercises: ungrouped });
  const firstName = str(raw.first_name)?.trim() || null;
  return {
    kind: raw.kind,
    title: raw.title,
    monthStart: isMonthStart(raw.month_start_date) ? raw.month_start_date : null,
    notes: str(raw.notes),
    firstName: raw.kind === "client" ? firstName : null,
    days: applyAdjustments(viewDays(days, lang), parseAdjustments(raw.adjustments), lang).filter((day) => day.exercises.length > 0),
  };
}
