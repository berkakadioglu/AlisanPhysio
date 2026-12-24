/**
 * What a client's phone sends to the server: finished workouts, a copy of the
 * unfinished one, opened days, pain reports, the ticks of the daily routine. Every item can be sent twice without harm. Both sides use this
 * file: the phone reads its waiting list with it, the server (route
 * dashboard/records) checks what arrived before any of it becomes a row. Pure.
 */
import { asCheck, type DailyCheck } from "@/lib/daily";
import { isPainLevel, type PainDraft } from "@/lib/pain";
import { localDay } from "@/lib/week";
import { isEmptied, parseLogEntry, serializeSession, type WorkoutLogEntry } from "@/lib/workout";
import { readKept, type AccountWorkout, type KnownVersions, type StoredWorkout } from "@/lib/workout-keep";

export type RecordItem =
  | { kind: "workout"; id: string; program: string; day: string; entry: WorkoutLogEntry }
  | RunningItem
  | { kind: "open"; id: string; program: string; day: string }
  /** One day of the daily routine; its id is the day, so the newest state of a day replaces the one that waits. */
  | { kind: "daily"; id: string; check: DailyCheck }
  | { kind: "pain"; id: string; report: PainDraft }
  /** "Fine today" on an earlier report. */
  | { kind: "fine"; id: string; at: number }
  /** The client removed a report. */
  | { kind: "gone"; id: string };

/**
 * The copy of an unfinished workout for the account (migration 0027): the
 * newest state replaces the one that waits.
 */
export interface RunningItem {
  kind: "running";
  /** The workout's own id, which its record will have too. */
  id: string;
  program: string;
  dayNumber: number;
  /** Its last change (WorkoutSession.changedAt). */
  at: number;
  /** As the phone keeps it (serializeSession); null when everything was unticked: the copy goes. */
  state: object | null;
  /** The versions on the account that are in it. Any other one is another phone's work and is not written over. */
  known: KnownVersions;
}

/** What became of a copy. Only "saved" lets the screen say so. */
export type CopyAnswer =
  | { is: "saved" }
  /** The database has no place for it (yet), or never takes it: the phone alone keeps it. */
  | { is: "none" }
  /** Finished meanwhile, on another phone or in another tab. */
  | { is: "finished" }
  /** Another phone went on with it: its version, to be put together with this one. */
  | { is: "other"; copy: AccountWorkout };

/** Items in one request. */
export const RECORDS_PER_SEND = 25;
export const WORDS_MAX = 1000;
const NAME_MAX = 300;
const EXERCISES_MAX = 200;
/** A key with the number of a second one of its kind. */
const KEY_MAX = NAME_MAX + 4;
/** The table takes 100 KB, written out with spaces. */
const STATE_MAX = 60_000;
/** So many changes may wait for an answer; of more, the last ones count. */
const SENT_MAX = 100;
const DAY_MS = 86_400_000;

export const recordKey = (item: Pick<RecordItem, "kind" | "id">): string => `${item.kind}:${item.id}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const at = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === v;
};
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0 && v < 8.64e15;
const isText = (v: unknown, max = NAME_MAX): v is string => typeof v === "string" && v.trim() !== "" && v.length <= max;
const isDayNumber = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 100;

/** A log entry holds everything the table wants (one of the old list does not, and nothing is made up). */
export const isSendable = (entry: WorkoutLogEntry): boolean =>
  isUuid(entry.id) &&
  isDayNumber(entry.dayNumber) &&
  entry.dayTitle.length <= NAME_MAX &&
  isTime(entry.startedAt) &&
  isTime(entry.finishedAt) &&
  entry.finishedAt >= entry.startedAt! &&
  entry.seconds !== null &&
  entry.seconds >= 1 &&
  entry.seconds <= 2 * (DAY_MS / 1000) &&
  entry.exercises !== null &&
  entry.exercises.length >= 1 &&
  entry.exercises.length <= EXERCISES_MAX &&
  entry.exercises.every((e) => isText(e.key) && isText(e.name)) &&
  entry.total <= EXERCISES_MAX;

/** A log entry on its way to the server, on the client's own day; null for one that can't go there. */
export const workoutItem = (program: string, entry: WorkoutLogEntry): RecordItem | null =>
  isSendable(entry) ? { kind: "workout", id: entry.id!, program, day: localDay(entry.finishedAt), entry } : null;

/** A running workout as the phone keeps it, on its way to the account; null for one without an id (only looked at). */
export function runningItem(program: string, { dayNumber, raw }: StoredWorkout, upTo = 0): RunningItem | null {
  const session = readKept(raw)?.session;
  if (!session?.id || session.changedAt === null) return null;
  const state = isEmptied(session) ? null : (JSON.parse(raw) as object);
  return { kind: "running", id: session.id, program, dayNumber, at: session.changedAt, state, known: { upTo, sent: [] } };
}

export const dailyItem = (check: DailyCheck): RecordItem => ({ kind: "daily", id: check.day, check });

/** A day of the routine as the table takes it: the phone's calendar can only be a day beside its clock. */
function dailyFrom(v: unknown): DailyCheck | null {
  const check = asCheck(v);
  if (!check || !isDay(check.day) || !isUuid(check.program) || !isTime(check.at)) return null;
  if (check.total > EXERCISES_MAX || check.done.length > EXERCISES_MAX || !check.done.every((key) => isText(key, KEY_MAX))) return null;
  if ((check.all && check.done.length === 0) || Math.abs(Date.parse(`${check.day}T12:00:00Z`) - check.at) > 2 * DAY_MS) return null;
  return check;
}

export const dailyRow = (clientId: string, check: DailyCheck) => ({
  client_id: clientId,
  local_date: check.day,
  program_id: check.program,
  done: check.done,
  total: check.total,
  all_done: check.all,
  changed_at: iso(check.at),
});

/** What the next state of a waiting copy knows: the waiting one may have reached the account without this phone hearing of it. */
export function knownBy(waiting: Pick<RunningItem, "at" | "known">, upTo = 0): KnownVersions {
  const base = Math.max(waiting.known.upTo, upTo);
  return { upTo: base, sent: [...new Set([...waiting.known.sent, waiting.at])].filter((at) => at > base).slice(-SENT_MAX) };
}

/** Checked by reading it as the phone would, and written anew from that: nothing else gets in. */
function runningFrom(o: Record<string, unknown>): RunningItem | null {
  if (!isUuid(o.id) || !isUuid(o.program) || !isDayNumber(o.dayNumber) || !isTime(o.at)) return null;
  const { upTo, sent } = (o.known ?? {}) as Record<string, unknown>;
  if (!(upTo === 0 || isTime(upTo)) || !Array.isArray(sent) || sent.length > SENT_MAX || !sent.every(isTime)) return null;
  const item = { kind: "running" as const, id: o.id, program: o.program, dayNumber: o.dayNumber, at: o.at, known: { upTo, sent } };
  if (o.state === null) return { ...item, state: null };
  const raw = o.state && typeof o.state === "object" ? JSON.stringify(o.state) : "";
  const kept = raw.length <= STATE_MAX ? readKept(raw) : null;
  if (!kept || kept.session.id !== o.id || kept.session.changedAt !== o.at || kept.day.asks.length > EXERCISES_MAX) return null;
  return { ...item, state: JSON.parse(serializeSession(kept.session, kept.day.fingerprint, kept.day)) as object };
}

export const runningRow = (clientId: string, item: RunningItem) => ({
  id: item.id,
  client_id: clientId,
  program_id: item.program,
  day_number: item.dayNumber,
  state: item.state,
  changed_at: iso(item.at),
});

export const RUNNING_COLUMNS = "id, program_id, day_number, state, changed_at";

export interface RunningRow {
  id: string;
  program_id: string;
  day_number: number;
  state: unknown;
  changed_at: string;
}

export const accountWorkout = (row: RunningRow): AccountWorkout => ({
  id: row.id,
  program: row.program_id,
  dayNumber: row.day_number,
  raw: JSON.stringify(row.state),
  changedAt: Date.parse(row.changed_at),
});

function painFrom(v: unknown): PainDraft | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (!isUuid(r.id) || !isUuid(r.program) || !isDayNumber(r.dayNumber)) return null;
  if (typeof r.dayTitle !== "string" || r.dayTitle.length > NAME_MAX || !isText(r.key) || !isText(r.name)) return null;
  if (!isPainLevel(r.level) || !(r.choice === null || r.choice === "slower" || r.choice === "skip")) return null;
  if (!(r.words === null || typeof r.words === "string") || !isTime(r.at) || !isDay(r.day)) return null;
  return {
    id: r.id,
    program: r.program,
    dayNumber: r.dayNumber,
    dayTitle: r.dayTitle,
    key: r.key,
    name: r.name,
    level: r.level,
    choice: r.choice,
    words: r.words?.trim().slice(0, WORDS_MAX) || null,
    at: r.at,
    day: r.day,
  };
}

/** One item, checked field by field; null when it is not one. */
export function recordFrom(v: unknown): RecordItem | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  switch (o.kind) {
    case "workout": {
      const entry = parseLogEntry(o.entry);
      if (!entry || !isSendable(entry) || entry.id !== o.id || !isUuid(o.program) || !isDay(o.day)) return null;
      return { kind: "workout", id: entry.id!, program: o.program, day: o.day, entry };
    }
    case "running":
      return runningFrom(o);
    case "open":
      if (!isUuid(o.program) || !isDay(o.day)) return null;
      return { kind: "open", id: `${o.program}:${o.day}`, program: o.program, day: o.day };
    case "daily": {
      const check = dailyFrom(o.check);
      return check && check.day === o.id ? { kind: "daily", id: check.day, check } : null;
    }
    case "pain": {
      const report = painFrom(o.report);
      return report && report.id === o.id ? { kind: "pain", id: report.id, report } : null;
    }
    case "fine":
      return isUuid(o.id) && isTime(o.at) ? { kind: "fine", id: o.id, at: o.at } : null;
    case "gone":
      return isUuid(o.id) ? { kind: "gone", id: o.id } : null;
    default:
      return null;
  }
}

const iso = (at: number) => new Date(at).toISOString();

export function workoutRow(clientId: string, item: Extract<RecordItem, { kind: "workout" }>) {
  const { entry } = item;
  return {
    id: item.id,
    client_id: clientId,
    program_id: item.program,
    day_number: entry.dayNumber,
    day_title: entry.dayTitle,
    local_date: item.day,
    started_at: iso(entry.startedAt!),
    finished_at: iso(entry.finishedAt),
    seconds: entry.seconds,
    exercises_done: entry.done,
    exercises_total: entry.total,
    exercises: entry.exercises,
  };
}

/** The half of a report its client may change later. */
export const painChanges = (r: PainDraft) => ({ level: r.level, choice: r.choice, words: r.words });

export function painInsert(clientId: string, r: PainDraft) {
  return {
    id: r.id,
    client_id: clientId,
    program_id: r.program,
    day_number: r.dayNumber,
    day_title: r.dayTitle,
    exercise_key: r.key,
    exercise_name: r.name,
    reported_at: iso(r.at),
    local_date: r.day,
    ...painChanges(r),
  };
}

/** A time from a phone whose clock is wrong by more than a day is not written down. */
export const isFuture = (item: RecordItem, now: number): boolean => {
  const at =
    item.kind === "workout" ? item.entry.finishedAt : item.kind === "daily" ? item.check.at : item.kind === "pain" ? item.report.at : item.kind === "fine" || item.kind === "running" ? item.at : 0;
  return at > now + DAY_MS;
};

export interface DbError {
  code?: string;
  message?: string;
}

/**
 * What a failed write means. "later": the table is not there yet, the
 * connection or the session is gone; the phone keeps the item. "never": the
 * database will always refuse it (not their program any more, a broken value).
 */
export function refusal(error: DbError): "later" | "never" {
  const code = error.code ?? "";
  return /^(22|23|42501$)/.test(code) ? "never" : "later";
}

/** The table or a column is missing: its migration has not run yet. */
export const isMissing = (error: DbError | null | undefined): boolean =>
  ["PGRST205", "PGRST204", "PGRST202", "PGRST200", "42P01", "42703"].includes(error?.code ?? "");
