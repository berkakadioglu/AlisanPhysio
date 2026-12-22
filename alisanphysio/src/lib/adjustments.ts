/**
 * What Alişan skipped or changed in one month's program (program_adjustments,
 * migration 0025). The program itself stays as he wrote it; the days are
 * adjusted where they are built, at every place the exercise appears. Pure.
 */
import { sameExercise } from "@/lib/exercise-key";
import type { Lang } from "@/lib/i18n";
import { viewExercise, type ViewDay, type ViewExercise } from "@/lib/programme-view";

/** The exercise to do instead: a snapshot, so a later change in the library leaves it alone. */
export interface Replacement {
  libraryId: string | null;
  name: string;
  videoUrl: string | null;
  instructions: string | null;
  sets: number | null;
  reps: string | null;
}

export interface Adjustment {
  id: string;
  key: string;
  name: string;
  kind: "skip" | "change";
  replacement: Replacement | null;
  /** What Alişan wrote himself; null = the usual sentence. */
  message: string | null;
  createdAt: string;
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

function replacementFrom(v: unknown): Replacement | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const row = v as Record<string, unknown>;
  const name = text(row.name)?.trim();
  if (!name) return null;
  return {
    libraryId: text(row.library_id),
    name,
    videoUrl: text(row.video_url),
    instructions: text(row.instructions),
    sets: typeof row.sets === "number" && Number.isInteger(row.sets) ? row.sets : null,
    reps: text(row.reps),
  };
}

/** The snapshot as it is stored. */
export function replacementRow(r: Replacement) {
  return { library_id: r.libraryId, name: r.name, video_url: r.videoUrl, instructions: r.instructions, sets: r.sets, reps: r.reps };
}

/** Rows of the table or of the private link's function; what can't be used is left out. */
export function parseAdjustments(rows: unknown): Adjustment[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row): Adjustment[] => {
    if (!row || typeof row !== "object") return [];
    const r = row as Record<string, unknown>;
    const key = text(r.exercise_key);
    const name = text(r.exercise_name);
    if (!key || !name || (r.kind !== "skip" && r.kind !== "change")) return [];
    const replacement = r.kind === "change" ? replacementFrom(r.replacement) : null;
    if (r.kind === "change" && !replacement) return [];
    return [
      {
        id: text(r.id) ?? `${r.kind}:${key}`,
        key,
        name,
        kind: r.kind,
        replacement,
        message: text(r.message),
        createdAt: text(r.created_at) ?? "",
      },
    ];
  });
}

export interface Adjusted {
  /** Skipped by Alişan. */
  off: boolean;
  replacement: Replacement | null;
  /** The name before the last change. */
  was: string | null;
}

/** One exercise: a change can itself be skipped or changed again, but never runs in a circle. */
export function adjustmentFor(exercise: { name: string; libraryId?: string | null }, active: readonly Adjustment[]): Adjusted {
  const used = new Set<Adjustment>();
  const out: Adjusted = { off: false, replacement: null, was: null };
  let shown: { name: string; libraryId?: string | null } = exercise;
  for (;;) {
    const next = active.find((a) => !used.has(a) && sameExercise(a, shown));
    if (!next) return out;
    used.add(next);
    if (next.kind === "skip" || !next.replacement) return { ...out, off: true };
    out.was = shown.name;
    out.replacement = next.replacement;
    shown = next.replacement;
  }
}

function adjustedView(exercise: ViewExercise, active: readonly Adjustment[], lang: Lang): ViewExercise {
  const { off, replacement, was } = adjustmentFor(exercise, active);
  const shown: ViewExercise =
    replacement && was
      ? {
          ...viewExercise(
            {
              name: replacement.name,
              sets: replacement.sets,
              reps: replacement.reps,
              instructions: replacement.instructions,
              media_url: replacement.videoUrl,
              library_video_url: null,
              library_id: replacement.libraryId,
            },
            exercise.key,
            lang,
          ),
          planned: exercise.name,
          was,
        }
      : exercise;
  return off ? { ...shown, off: true } : shown;
}

export function applyAdjustments(days: ViewDay[], active: readonly Adjustment[], lang: Lang): ViewDay[] {
  if (active.length === 0) return days;
  return days.map((day) => ({ ...day, exercises: day.exercises.map((e) => adjustedView(e, active, lang)) }));
}

/** The same for the rows a PDF is made from; there a skipped exercise is left out. */
export function adjustRows<
  T extends {
    name: string;
    sets: number | null;
    reps: string | null;
    instructions: string | null;
    media_url: string | null;
    library_id?: string | null;
    youtube_url?: string | null;
  },
>(rows: T[], active: readonly Adjustment[]): T[] {
  if (active.length === 0) return rows;
  return rows.flatMap((row) => {
    const { off, replacement } = adjustmentFor({ name: row.name, libraryId: row.library_id }, active);
    if (off) return [];
    if (!replacement) return [row];
    return [
      {
        ...row,
        name: replacement.name,
        sets: replacement.sets,
        reps: replacement.reps,
        instructions: replacement.instructions,
        media_url: replacement.videoUrl,
        library_id: replacement.libraryId,
        youtube_url: null,
      },
    ];
  });
}
