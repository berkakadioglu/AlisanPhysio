"use client";

/**
 * Sends what waits on the phone (lib/outbox) to the server: when the program
 * is opened, after every new item, when the phone is back online or back in
 * the hand. One request at a time; what did not arrive simply stays.
 */
import { useEffect, useSyncExternalStore } from "react";
import { addToOutbox, withoutSent } from "@/lib/outbox";
import { RECORDS_PER_SEND, workoutItem, type RecordItem } from "@/lib/records";
import type { WorkoutLogEntry } from "@/lib/workout";
import { readOutbox, writeOutbox } from "./workout-storage";

const ADDRESS = "/dashboard/records";
const TIMEOUT_MS = 20_000;
const RETRY_MS = 30_000;
/** Browsers let a request outlive its page only up to 64 KB. */
const KEEPALIVE_MAX = 60_000;

export interface OutboxState {
  items: readonly RecordItem[];
  /** The last try did not get through. */
  stuck: boolean;
}

const EMPTY: OutboxState = { items: [], stuck: false };
const states = new Map<string, OutboxState>();
const listeners = new Set<() => void>();
/** A browser that keeps nothing: the list lives as long as the page. */
const kept = new Map<string, readonly RecordItem[]>();

/** Another tab may have written or sent something: the phone's list is the true one. */
const stored = (client: string): readonly RecordItem[] => kept.get(client) ?? readOutbox(client) ?? [];

function show(client: string, change: Partial<OutboxState>) {
  states.set(client, { ...(states.get(client) ?? EMPTY), ...change });
  for (const listener of listeners) listener();
}

function keep(client: string, items: RecordItem[]) {
  if (writeOutbox(client, items)) kept.delete(client);
  else kept.set(client, items);
  show(client, { items });
}

/** What arrived, or null when nobody answered. */
async function post(client: string, items: readonly RecordItem[]): Promise<string[] | null> {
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
    const answer = (await response.json()) as { arrived?: unknown };
    return Array.isArray(answer.arrived) ? answer.arrived.filter((key): key is string => typeof key === "string") : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

const flying = new Map<string, Promise<void>>();

async function send(client: string): Promise<void> {
  for (;;) {
    const items = stored(client);
    if (items.length === 0) return show(client, { items, stuck: false });
    const batch = items.slice(0, RECORDS_PER_SEND);
    const arrived = await post(client, batch);
    const left = withoutSent(stored(client), batch, arrived ?? []);
    if (arrived?.length) keep(client, left);
    // Nothing moved: the connection, or a database that has no place for it yet.
    if (!arrived?.length) return show(client, { items: left, stuck: true });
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
  if (later) keep(client, addToOutbox(stored(client), item));
  else record(client, item);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The waiting list of a signed-in client; a null client (staff, the private link) has none and sends nothing. */
export function useOutbox(client: string | null): OutboxState {
  const state = useSyncExternalStore(
    subscribe,
    () => (client ? (states.get(client) ?? EMPTY) : EMPTY),
    () => EMPTY,
  );

  useEffect(() => {
    if (!client) return;
    const go = () => {
      if (stored(client).length) void sendRecords(client);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") go();
    };
    show(client, { items: stored(client) });
    go();
    window.addEventListener("online", go);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", go);
      document.removeEventListener("visibilitychange", onVisible);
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
