/**
 * "Hurts?": a client's pain reports. HEALTH DATA: only the client and staff may
 * read them, so they never go to the private link, a log or a file. Pure; the
 * phone keeps a report until the server has it (lib/outbox), the table and its
 * rules are in migration 0025.
 */
import { sameExercise } from "@/lib/exercise-key";
import { daysBetween } from "@/lib/week";

export const PAIN_LEVELS = ["little", "lot", "stopped"] as const;
export type PainLevel = (typeof PAIN_LEVELS)[number];
/** What the client does about it. */
export type PainChoice = "slower" | "skip";

export const isPainLevel = (v: unknown): v is PainLevel => PAIN_LEVELS.includes(v as PainLevel);

/** The client's half of a report. */
export interface PainDraft {
  /** Made on the phone, so it can be sent twice. */
  id: string;
  program: string;
  dayNumber: number;
  dayTitle: string;
  key: string;
  name: string;
  level: PainLevel;
  choice: PainChoice | null;
  words: string | null;
  at: number;
  /** The client's calendar day, "2026-12-10". */
  day: string;
}

export interface PainReport extends Omit<PainDraft, "program"> {
  /** Null when Alişan deleted the program. */
  program: string | null;
  /** "Fine today", tapped the next time. */
  fineAt: number | null;
  seenAt: number | null;
  answer: string | null;
  answeredAt: number | null;
}

export const PAIN_COLUMNS =
  "id, client_id, program_id, day_number, day_title, exercise_key, exercise_name, level, choice, words, reported_at, local_date, fine_at, seen_at, answer, answered_at";

export interface PainRow {
  id: string;
  client_id: string;
  program_id: string | null;
  day_number: number;
  day_title: string;
  exercise_key: string;
  exercise_name: string;
  level: PainLevel;
  choice: PainChoice | null;
  words: string | null;
  reported_at: string;
  local_date: string;
  fine_at: string | null;
  seen_at: string | null;
  answer: string | null;
  answered_at: string | null;
}

const ms = (iso: string | null) => (iso === null ? null : Date.parse(iso));

export const painReport = (row: PainRow): PainReport => ({
  id: row.id,
  program: row.program_id,
  dayNumber: row.day_number,
  dayTitle: row.day_title,
  key: row.exercise_key,
  name: row.exercise_name,
  level: row.level,
  choice: row.choice,
  words: row.words,
  at: Date.parse(row.reported_at),
  day: row.local_date,
  fineAt: ms(row.fine_at),
  seenAt: ms(row.seen_at),
  answer: row.answer,
  answeredAt: ms(row.answered_at),
});

/** What happened on this phone since the page was made: a report, "fine today", or null = removed. */
export type LocalPain = { draft?: PainDraft; fineAt?: number } | null;

/** The reports as the client sees them now, newest first. */
export function liveReports(server: readonly PainReport[], local: ReadonlyMap<string, LocalPain>): PainReport[] {
  const out = new Map<string, PainReport>(server.map((r) => [r.id, r]));
  for (const [id, change] of local) {
    const known = out.get(id);
    if (change === null) {
      out.delete(id);
      continue;
    }
    if (!known && !change.draft) continue;
    const base: PainReport = known ?? { ...change.draft!, fineAt: null, seenAt: null, answer: null, answeredAt: null };
    out.set(id, {
      ...base,
      ...change.draft,
      fineAt: change.fineAt ?? base.fineAt,
      // Another level than the one he saw: he looks at it again.
      seenAt: change.draft && change.draft.level !== base.level ? null : base.seenAt,
    });
  }
  return [...out.values()].sort((a, b) => b.at - a.at);
}

/** After this many days "last time" says nothing about today. */
export const PAIN_ASK_DAYS = 60;

/**
 * One exercise: the report of this workout, or else the last one when it still
 * asks "How is it today?". `since` is the start of the running workout, which
 * may be older than midnight.
 */
export function painState(
  reports: readonly PainReport[],
  exercise: { name: string; libraryId?: string | null },
  { today, since }: { today: string; since: number | null },
): { now: PainReport | null; before: PainReport | null } {
  const mine = reports.filter((r) => sameExercise(r, exercise)).sort((a, b) => b.at - a.at);
  const now = mine.find((r) => r.day === today || (since !== null && r.at >= since)) ?? null;
  const last = now ? null : (mine[0] ?? null);
  const asks = last !== null && last.fineAt === null && daysBetween(last.day, today) <= PAIN_ASK_DAYS;
  return { now, before: asks ? last : null };
}
