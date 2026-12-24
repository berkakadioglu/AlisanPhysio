"use client";

/**
 * The daily routine on one page: what is ticked today, and the taps that change
 * it. The phone keeps every tap at once; on the client's own pages it then goes
 * to the account like everything else (components/workout/outbox). What the
 * account has came with the page: of two states of a day the later one counts.
 * A new day starts empty by itself, also on a page that stays open over
 * midnight: only the days' own dates decide.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { record, type OutboxState } from "@/components/workout/outbox";
import { dailyKey, openDaily, readDaily, writeDaily } from "@/components/workout/workout-storage";
import {
  dailyCheck,
  dailyState,
  daysThisWeek,
  mergeChecks,
  routineKeys,
  tapAll,
  tapOne,
  type DailyCheck,
  type DailyState,
} from "@/lib/daily";
import type { ViewDay } from "@/lib/programme-view";
import { dailyItem } from "@/lib/records";
import { addDays, localDay } from "@/lib/week";

const NONE: readonly DailyCheck[] = [];

export interface DailyDesk {
  state: DailyState;
  /** Exercises that ask for nothing today, by place. */
  off: readonly boolean[];
  /** On how many days of this week it was done, today with it. */
  week: number;
  /** The circle on the strip, and the button at the foot of the sheet. Returns whether all of it is done now. */
  toggleAll: () => boolean;
  /** One circle in the sheet; returns whether that was the last one. */
  toggle: (at: number) => boolean;
  /** Back to what it was before the last tap. */
  undo: () => void;
}

export function useDaily({
  day,
  program,
  scope,
  server = NONE,
  client = null,
  outbox,
  today,
  leftOut,
}: {
  day: ViewDay;
  program: string;
  /** Where the phone keeps it: the client's id, the staff preview's place, or a hash of the private link. */
  scope: string | null;
  /** The account's days, as they came with the page. */
  server?: readonly DailyCheck[];
  /** Whose ticks go to the account; null = nobody's. */
  client?: string | null;
  outbox?: OutboxState;
  /** The phone's calendar day as the page shows it. */
  today: string;
  /** Exercises the client leaves out today because they hurt, by place. */
  leftOut?: readonly boolean[];
}): DailyDesk {
  const keys = useMemo(() => routineKeys(day.exercises), [day]);
  const off = useMemo(() => day.exercises.map((e, i) => Boolean(e.off) || Boolean(leftOut?.[i])), [day, leftOut]);
  const routine = useMemo(() => ({ keys, off }), [keys, off]);

  /** What this page and the phone know. Empty until the phone was read: the server has no phone. */
  const [mine, setMine] = useState<readonly DailyCheck[]>(NONE);
  const mineRef = useRef(mine);
  const keep = useCallback((next: readonly DailyCheck[]) => {
    mineRef.current = next;
    setMine(next);
  }, []);

  // Everything that waits to be sent, also when the phone keeps no list of days (private mode).
  const waiting = useMemo(() => (outbox?.items ?? []).flatMap((item) => (item.kind === "daily" ? [item.check] : [])), [outbox?.items]);
  const checks = useMemo(() => mergeChecks(mergeChecks(server, mine), waiting), [server, mine, waiting]);
  const checksRef = useRef(checks);
  useEffect(() => {
    checksRef.current = checks;
  }, [checks]);

  useEffect(() => {
    openDaily(scope);
    const read = () => keep(writeDaily(scope, mergeChecks(server, mineRef.current)));
    // The phone's storage is the outside world.
    const first = window.setTimeout(read, 0);
    const onVisible = () => {
      if (document.visibilityState === "visible") read();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || (scope && event.key === dailyKey(scope))) keep(mergeChecks(readDaily(scope), mineRef.current));
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearTimeout(first);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onStorage);
    };
  }, [scope, server, keep]);

  // The phone has a later state than the account, and nothing waits: it was lost on the way (another tab, an old list).
  useEffect(() => {
    if (!client || !outbox) return;
    const there = new Map(server.map((check) => [check.day, check.at]));
    const recent = addDays(localDay(Date.now()), -6);
    const lost = mine.filter((check) => check.program !== "" && check.day >= recent && check.at > (there.get(check.day) ?? 0));
    for (const check of lost) if (!sent.has(`${client}:${check.day}:${check.at}`) && !waiting.some((w) => w.day === check.day)) send(client, check);
  }, [client, outbox, mine, server, waiting]);

  const before = useRef<{ day: string; ticked: boolean[] } | null>(null);
  const change = useCallback(
    (next: (state: DailyState) => boolean[], undoing = false): boolean => {
      const now = Date.now();
      const date = localDay(now);
      const old = checksRef.current.find((check) => check.day === date) ?? null;
      const state = dailyState(routine, old);
      before.current = undoing ? null : { day: date, ticked: state.ticked };
      const check = dailyCheck(routine, next(state), { day: date, program, now, before: old });
      const all = writeDaily(scope, mergeChecks([check], mineRef.current));
      checksRef.current = mergeChecks(checksRef.current, all);
      keep(all);
      if (client) send(client, check);
      return dailyState(routine, check).all;
    },
    [routine, program, scope, client, keep],
  );

  const state = useMemo(() => dailyState(routine, checks.find((check) => check.day === today)), [routine, checks, today]);
  const week = useMemo(() => {
    const others = checks.filter((check) => check.day !== today);
    return daysThisWeek(others, today) + (state.all ? 1 : 0);
  }, [checks, state.all, today]);

  const toggleAll = useCallback(() => change((now) => tapAll(routine, now)), [change, routine]);
  const toggle = useCallback((at: number) => change((now) => tapOne(now, at)), [change]);
  const undo = useCallback(() => {
    const was = before.current;
    if (was && was.day === localDay(Date.now())) change(() => was.ticked, true);
  }, [change]);

  return useMemo(() => ({ state, off, week, toggleAll, toggle, undo }), [state, off, week, toggleAll, toggle, undo]);
}

/** What this page has handed to the waiting list: the same state is not put there twice. */
const sent = new Set<string>();

function send(client: string, check: DailyCheck) {
  sent.add(`${client}:${check.day}:${check.at}`);
  record(client, dailyItem(check));
}
