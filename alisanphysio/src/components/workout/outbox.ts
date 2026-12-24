"use client";

/**
 * Sends what waits on the phone (lib/outbox) to the server: when the program
 * is opened, after every new item, when the phone is back online or back in
 * the hand, and when the page goes. One request at a time (only the page on
 * its way out does not wait for it); what did not arrive simply stays.
 *
 * For the copies of unfinished workouts it also knows what the account has:
 * which change it confirmed, what another phone did meanwhile, what is over.
 */
import { useEffect, useSyncExternalStore } from "react";
import { addToOutbox, nextBatch, withCopy, withoutSent } from "@/lib/outbox";
import { knownBy, recordKey, runningItem, workoutItem, type CopyAnswer, type RecordItem, type RunningItem } from "@/lib/records";
import { worthKeeping, type WorkoutLogEntry, type WorkoutSession } from "@/lib/workout";
import { knowsVersion, type AccountWorkout, type KnownVersions, type StoredWorkout } from "@/lib/workout-keep";
import { readCopies, readOutbox, writeCopies, writeOutbox } from "./workout-storage";

const ADDRESS = "/dashboard/records";
const TIMEOUT_MS = 20_000;
const RETRY_MS = 30_000;
/** Browsers let a request outlive its page only up to 64 KB. */
const KEEPALIVE_MAX = 60_000;

export interface OutboxState {
  items: readonly RecordItem[];
  /** The phone's storage took the list: it is still there when the page is gone. */
  onPhone: boolean;
  /** The last try did not get through. */
  stuck: boolean;
  /** Per unfinished workout: the last change the account confirmed. */
  saved: ReadonlyMap<string, number>;
  /** The database has no place for unfinished workouts. */
  noPlace: boolean;
  /** Another number when an answer told something new about a workout: another phone went on with it, or finished it. */
  news: number;
}

const EMPTY: OutboxState = { items: [], onPhone: true, stuck: false, saved: new Map(), noPlace: false, news: 0 };
const states = new Map<string, OutboxState>();
const listeners = new Set<() => void>();
/** A browser that keeps nothing: the list lives as long as the page. */
const kept = new Map<string, readonly RecordItem[]>();

/** Another tab may have written or sent something: the phone's list is the true one. */
const stored = (client: string): readonly RecordItem[] => kept.get(client) ?? readOutbox(client) ?? [];
const stateOf = (client: string): OutboxState => states.get(client) ?? EMPTY;

function show(client: string, change: Partial<OutboxState>) {
  states.set(client, { ...stateOf(client), ...change });
  for (const listener of listeners) listener();
}

function keep(client: string, items: RecordItem[]) {
  const onPhone = writeOutbox(client, items);
  if (onPhone) kept.delete(client);
  else kept.set(client, items);
  show(client, { items, onPhone });
}

// ---------------------------------------------------------------------------
// The copies of unfinished workouts. A workout's id is random: no client needed.

/** The exercise on the screen in the copy the account confirmed. */
const places = new Map<string, number>();
/** What another phone made of a workout, as an answer told it. */
const elsewhere = new Map<string, AccountWorkout>();
/** Finished, as far as this page knows. */
const over = new Set<string>();
/** Let go of without a record: the versions of the copy that go with it. */
const letGo = new Map<string, KnownVersions>();
/** Copies that wait to be put together with `elsewhere`, as they were sent. */
const aside = new Map<string, string>();
/** What the phone keeps of the open program, for the page on its way out. */
const holders = new Set<() => readonly StoredWorkout[]>();
const programs = new Map<() => readonly StoredWorkout[], string>();

const isAside = (item: RecordItem) => aside.get(recordKey(item)) === JSON.stringify(item);
const waitingCopy = (client: string, id: string) =>
  stored(client).find((i): i is RunningItem => i.kind === "running" && i.id === id);

/** The last version of the account that this phone has, also when another tab heard of it. */
const versionOf = (client: string, id: string): number => Math.max(stateOf(client).saved.get(id) ?? 0, readCopies(client)[id] ?? 0);

/** The account has this version, and so has this phone. */
function confirm(client: string, id: string, at: number, place: number | undefined) {
  const copies = readCopies(client);
  const next = withCopy(copies, id, at);
  if (next !== copies) writeCopies(client, next);
  const before = stateOf(client).saved.get(id) ?? 0;
  if (before > at) return;
  if (place !== undefined) places.set(id, place);
  if (before === at) return;
  show(client, { saved: new Map(stateOf(client).saved).set(id, at) });
}

/** Let go of, or deleted: what is on its way takes the workout off the account. */
const isGone = (item: RunningItem) => item.state === null || !worthKeeping(item.state as unknown as WorkoutSession);

/** What the account has of these workouts, as this page knows it: what came with it, and what the answers told since. */
export function accountCopies(client: string, loaded: readonly AccountWorkout[]): AccountWorkout[] {
  const newest = new Map<string, AccountWorkout>();
  for (const copy of [...loaded, ...elsewhere.values()]) {
    const other = newest.get(copy.id);
    if (!other || other.changedAt < copy.changedAt) newest.set(copy.id, copy);
  }
  return [...newest.values()].filter(({ id, changedAt }) => {
    const waits = waitingCopy(client, id);
    const gone = letGo.get(id) ?? (waits && isGone(waits) ? knownBy(waits) : null);
    return !over.has(id) && !(gone && knowsVersion(gone, changedAt));
  });
}

export const isOver = (id: string): boolean => over.has(id);

/** The workouts with a change the account has not confirmed, and the versions of theirs this phone knows. */
export function unsentCopies(client: string): Map<string, KnownVersions> {
  const all = stored(client).filter((i): i is RunningItem => i.kind === "running" && i.state !== null);
  return new Map(all.map((item) => [item.id, knownBy(item, versionOf(client, item.id))]));
}

/**
 * This version came with the page, or was put together with the phone's own:
 * from now on it is known here. Not the exercise on the screen in it: the page
 * before this one may have sent another one on its way out.
 */
export const knowCopy = (client: string, copy: AccountWorkout): void => confirm(client, copy.id, copy.changedAt, undefined);

/** The account does not have it like this; also when only another exercise is on the screen. */
function isUnsent(client: string, item: RunningItem): boolean {
  const place = (item.state as { at?: number } | null)?.at;
  return stateOf(client).saved.get(item.id) !== item.at || (place !== undefined && places.get(item.id) !== place);
}

function copyItem(client: string, program: string, workout: StoredWorkout): RunningItem | null {
  const item = runningItem(program, workout);
  if (!item || over.has(item.id)) return null;
  return { ...item, known: { upTo: versionOf(client, item.id), sent: [] } };
}

/** Sends a running workout as the phone keeps it, when the account does not have it like this. */
export function sendCopy(client: string, program: string, workout: StoredWorkout): void {
  if (stateOf(client).noPlace) return;
  const item = copyItem(client, program, workout);
  if (item && isUnsent(client, item)) record(client, item);
}

/**
 * The same after the phone was read (again): only a change nobody has sent or
 * put on the list yet, so that two tabs do not repeat each other. Another
 * exercise on the screen waits for the next change.
 */
export function sendCopyIfNew(client: string, program: string, workout: StoredWorkout): void {
  const item = copyItem(client, program, workout);
  if (!item || waitingCopy(client, item.id)?.at === item.at) return;
  // Another tab heard that it arrived.
  if (item.known.upTo === item.at) confirm(client, item.id, item.at, undefined);
  else sendCopy(client, program, workout);
}

/** A workout without anything to write down: its copy goes, and none of the versions this page knew comes back. */
export function dropCopy(client: string, program: string, { id, dayNumber, changedAt }: { id: string; dayNumber: number; changedAt: number }): void {
  const waits = waitingCopy(client, id);
  const upTo = versionOf(client, id);
  const known = waits ? knownBy(waits, upTo) : { upTo, sent: [] };
  letGo.set(id, { ...known, sent: [...known.sent, changedAt] });
  if (stateOf(client).noPlace) return;
  record(client, { kind: "running", id, program, dayNumber, at: changedAt, state: null, known });
}

/**
 * The client deleted it. The copy is not taken away but replaced by its emptied
 * state: another phone that still has the workout takes that as the later
 * change, instead of going on with it or writing it down. None of the versions
 * this page knew comes back.
 */
export function discardCopy(client: string, program: string, { id, changedAt }: { id: string; changedAt: number }, emptied: StoredWorkout): void {
  const waits = waitingCopy(client, id);
  const upTo = versionOf(client, id);
  const known = waits ? knownBy(waits, upTo) : { upTo, sent: [] };
  letGo.set(id, { ...known, sent: [...known.sent, changedAt] });
  sendCopy(client, program, emptied);
}

// ---------------------------------------------------------------------------
// Sending

interface Answer {
  arrived: string[];
  copies: Record<string, CopyAnswer>;
}

/** What the server says, or null when nobody answered. */
async function post(client: string, items: readonly RecordItem[]): Promise<Answer | null> {
  const body = JSON.stringify({ client, items });
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(ADDRESS, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      // Signed out: the way to the login page is not an answer.
      redirect: "manual",
      keepalive: body.length < KEEPALIVE_MAX,
      signal: abort.signal,
    });
    if (!response.ok) return null;
    const answer = (await response.json()) as { arrived?: unknown; copies?: Answer["copies"] };
    if (!Array.isArray(answer.arrived)) return null;
    return { arrived: answer.arrived.filter((key): key is string => typeof key === "string"), copies: answer.copies ?? {} };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Takes what arrived off the list, and hears what became of the copies. True when anything moved. */
function take(client: string, batch: readonly RecordItem[], { arrived, copies }: Answer): boolean {
  let news = 0;
  for (const item of batch) {
    const answer = item.kind === "running" ? copies[item.id] : undefined;
    if (item.kind !== "running" || !answer) continue;
    if (answer.is === "saved") confirm(client, item.id, item.at, (item.state as { at?: number } | null)?.at);
    else if (answer.is === "none") show(client, { noPlace: true });
    else if (answer.is === "finished") over.add(item.id);
    else {
      elsewhere.set(item.id, answer.copy);
      aside.set(recordKey(item), JSON.stringify(item));
    }
    if (answer.is === "finished" || answer.is === "other") news++;
  }
  if (arrived.length) keep(client, withoutSent(stored(client), batch, arrived));
  if (news) show(client, { news: stateOf(client).news + 1 });
  return arrived.length > 0 || news > 0;
}

const flying = new Map<string, Promise<void>>();

async function send(client: string): Promise<void> {
  for (;;) {
    const items = stored(client);
    const batch = nextBatch(items, isAside);
    if (batch.length === 0) return show(client, { items, stuck: false });
    const answer = await post(client, batch);
    // Nothing moved: the connection, or a database that has no place for it yet.
    if (!answer || !take(client, batch, answer)) return show(client, { items: stored(client), stuck: true });
    show(client, { stuck: false });
  }
}

/** Never throws; a call while one is on its way waits for that one and looks again. */
export function sendRecords(client: string): Promise<void> {
  const before = flying.get(client);
  const run = (before ?? Promise.resolve()).then(() => send(client));
  const mine = run.catch(() => {}).finally(() => {
    if (flying.get(client) === mine) flying.delete(client);
  });
  flying.set(client, mine);
  return mine;
}

/**
 * The page is going, and may never come back: what waits, and the running
 * workout as the phone keeps it, go out now, beside a request that is on its
 * way. Nothing is written to the phone here.
 */
async function sendLast(client: string): Promise<void> {
  let items: RecordItem[] = [...stored(client)];
  if (!stateOf(client).noPlace) {
    for (const holder of holders) {
      for (const workout of holder()) {
        const item = copyItem(client, programs.get(holder)!, workout);
        if (item && isUnsent(client, item)) items = addToOutbox(items, item);
      }
    }
  }
  const batch: RecordItem[] = [];
  for (const item of nextBatch(items, isAside)) {
    if (JSON.stringify({ client, items: [...batch, item] }).length < KEEPALIVE_MAX) batch.push(item);
  }
  if (batch.length === 0) return;
  const answer = await post(client, batch);
  if (answer) take(client, batch, answer);
}

/** Keeps an item on the phone and sends it. */
export function record(client: string, item: RecordItem): void {
  keep(client, addToOutbox(stored(client), item));
  void sendRecords(client);
}

/**
 * A finished workout, on the day the client finished it. `later`: signed out
 * already, it only waits here for the next time they sign in.
 */
export function recordWorkout(client: string, program: string, entry: WorkoutLogEntry, later = false): void {
  const item = workoutItem(program, entry);
  if (!item) return;
  over.add(item.id);
  if (later) keep(client, addToOutbox(stored(client), item));
  else record(client, item);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** What the phone keeps of the open program goes along when the page goes. */
export function holdFor(program: string, read: () => readonly StoredWorkout[]): () => void {
  holders.add(read);
  programs.set(read, program);
  return () => {
    holders.delete(read);
    programs.delete(read);
  };
}

/** Where a finished workout is (components/deck: the last screen says it). */
export function whereIs({ items, onPhone, stuck }: OutboxState, id: string): "account" | "sending" | "waiting" | "page" {
  if (!items.some((item) => recordKey(item) === `workout:${id}`)) return "account";
  if (!stuck) return "sending";
  return onPhone ? "waiting" : "page";
}

/** The waiting list of a signed-in client; a null client (staff, the private link) has none and sends nothing. */
export function useOutbox(client: string | null): OutboxState {
  const state = useSyncExternalStore(
    subscribe,
    () => (client ? stateOf(client) : EMPTY),
    () => EMPTY,
  );

  useEffect(() => {
    if (!client) return;
    const go = () => {
      if (stored(client).length) void sendRecords(client);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") go();
      else void sendLast(client).catch(() => {});
    };
    show(client, { items: stored(client) });
    go();
    window.addEventListener("online", go);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", go);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [client]);

  const { stuck } = state;
  useEffect(() => {
    if (!client || !stuck) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void sendRecords(client);
    }, RETRY_MS);
    return () => window.clearInterval(id);
  }, [client, stuck]);

  return state;
}
