/**
 * The waiting list on a client's phone: what the server does not have yet, in
 * the order it happened. Pure; components/workout/outbox keeps and sends it.
 */
import { recordFrom, recordKey, type RecordItem } from "@/lib/records";

/** One list per client: another person on the same phone never sends it. */
export const outboxKey = (clientId: string): string => `twa-outbox:v1:${clientId}`;

/** The newest state of a thing is enough; removing a report takes everything about it along. */
export function addToOutbox(items: readonly RecordItem[], item: RecordItem): RecordItem[] {
  if (item.kind === "gone") {
    return [...items.filter((i) => i.id !== item.id || i.kind === "workout" || i.kind === "open"), item];
  }
  const key = recordKey(item);
  const at = items.findIndex((i) => recordKey(i) === key);
  return at < 0 ? [...items, item] : items.map((i, k) => (k === at ? item : i));
}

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
