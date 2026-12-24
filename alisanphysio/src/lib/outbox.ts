/**
 * The waiting list on a client's phone: what the server does not have yet, in
 * the order it happened. Pure; components/workout/outbox keeps and sends it.
 */
import { knownBy, recordFrom, recordKey, RECORDS_PER_SEND, type RecordItem } from "@/lib/records";

/** One list per client: another person on the same phone never sends it. */
export const outboxKey = (clientId: string): string => `twa-outbox:v1:${clientId}`;

/** Per unfinished workout the version of its copy that this phone has: every tab has to know it. */
export const copiesKey = (clientId: string): string => `twa-copies:v1:${clientId}`;
const COPIES_MAX = 20;

export type KnownCopies = Readonly<Record<string, number>>;

/** With a later version of one of them; the ones known longest go first. */
export function withCopy(copies: KnownCopies, id: string, changedAt: number): KnownCopies {
  if ((copies[id] ?? 0) >= changedAt) return copies;
  const { [id]: _before, ...rest } = copies;
  void _before;
  return Object.fromEntries([...Object.entries(rest), [id, changedAt] as const].slice(-COPIES_MAX));
}

/** Broken data gives none. Never throws. */
export function parseCopies(raw: string | null | undefined): KnownCopies {
  try {
    const parsed: unknown = JSON.parse(raw ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter((e): e is [string, number] => typeof e[1] === "number" && Number.isFinite(e[1])));
  } catch {
    return {};
  }
}

/**
 * The newest state of a thing is enough; removing a report takes everything
 * about it along, and a finished workout its unfinished copy, which never
 * comes back after it.
 */
export function addToOutbox(items: readonly RecordItem[], item: RecordItem): RecordItem[] {
  if (item.kind === "gone") {
    return [...items.filter((i) => i.id !== item.id || (i.kind !== "pain" && i.kind !== "fine" && i.kind !== "gone")), item];
  }
  if (item.kind === "running" && items.some((i) => i.kind === "workout" && i.id === item.id)) return [...items];
  // Another tab ticked later.
  if (item.kind === "daily" && items.some((i) => i.kind === "daily" && i.id === item.id && i.check.at > item.check.at)) return [...items];
  const rest = item.kind === "workout" ? items.filter((i) => i.kind !== "running" || i.id !== item.id) : items;
  const key = recordKey(item);
  const at = rest.findIndex((i) => recordKey(i) === key);
  if (at < 0) return [...rest, item];
  return rest.map((i, k) => (k !== at ? i : item.kind === "running" && i.kind === "running" ? { ...item, known: knownBy(i, item.known.upTo) } : item));
}

/**
 * The next request: copies of unfinished workouts go last, so that they never
 * hold up a finished one or a pain report. `aside` are those that wait for
 * something else than a connection.
 */
export function nextBatch(items: readonly RecordItem[], aside: (item: RecordItem) => boolean = () => false): RecordItem[] {
  const ready = items.filter((i) => !aside(i));
  return [...ready.filter((i) => i.kind !== "running"), ...ready.filter((i) => i.kind === "running")].slice(0, RECORDS_PER_SEND);
}

/** The workouts that are over on this phone (finished, or everything unticked), though the account has not heard of it yet. */
export const overIn = (items: readonly RecordItem[]): string[] =>
  items.filter((i) => i.kind === "workout" || (i.kind === "running" && i.state === null)).map((i) => i.id);

/** Without what arrived. An item that was changed while it was on its way stays. */
export function withoutSent(items: readonly RecordItem[], sent: readonly RecordItem[], arrived: readonly string[]): RecordItem[] {
  const done = new Set(arrived);
  const gone = new Map(sent.filter((i) => done.has(recordKey(i))).map((i) => [recordKey(i), JSON.stringify(i)]));
  return items.filter((i) => gone.get(recordKey(i)) !== JSON.stringify(i));
}

export const serializeOutbox = (items: readonly RecordItem[]): string => JSON.stringify(items);

/** Broken data gives [], broken items are dropped. Never throws. */
export function parseOutbox(raw: string | null | undefined): RecordItem[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(recordFrom).filter((i): i is RecordItem => i !== null) : [];
  } catch {
    return [];
  }
}
