"use client";

/**
 * "Hurts?" for one client: their reports as they are now (the server's, with
 * what this phone changed since over them) and the taps that change them.
 * Every tap is kept on the phone first and then sent (components/workout/outbox).
 */
import { useCallback, useMemo, useState } from "react";
import { exerciseKey } from "@/lib/exercise-key";
import { liveReports, painState, type LocalPain, type PainDraft, type PainLevel, type PainReport } from "@/lib/pain";
import type { ViewExercise } from "@/lib/programme-view";
import type { RecordItem } from "@/lib/records";
import { localDay } from "@/lib/week";
import { record, type OutboxState } from "@/components/workout/outbox";
import { recordId } from "@/components/workout/record-id";

/** "waiting" = kept on the phone, the last try did not get through. */
export type Arrival = "sent" | "sending" | "waiting";

export interface PainDesk {
  /** The client themself, and the database has a place for it: the staff preview only shows. */
  asks: boolean;
  reports: PainReport[];
  /** `since`: the start of the running workout. */
  find: (exercise: ViewExercise, since: number | null) => { now: PainReport | null; before: PainReport | null };
  report: (exercise: ViewExercise, day: { number: number; title: string }, level: PainLevel) => void;
  change: (report: PainReport, change: Partial<Pick<PainDraft, "level" | "choice" | "words">>) => void;
  remove: (report: PainReport) => void;
  fine: (report: PainReport) => void;
  arrival: (id: string) => Arrival;
}

/** What waits in the outbox about reports, as changes over the server's. */
function waiting(items: readonly RecordItem[]): Map<string, LocalPain> {
  const out = new Map<string, LocalPain>();
  for (const item of items) {
    if (item.kind === "pain") out.set(item.id, { ...out.get(item.id), draft: item.report });
    else if (item.kind === "fine") out.set(item.id, { ...out.get(item.id), fineAt: item.at });
    else if (item.kind === "gone") out.set(item.id, null);
  }
  return out;
}

export function usePain({
  client,
  program,
  server,
  outbox,
  today,
  asks,
}: {
  /** Null: nobody who can report anything here. */
  client: string | null;
  program: string | null;
  server: readonly PainReport[];
  outbox: OutboxState;
  today: string;
  asks: boolean;
}): PainDesk {
  /** Everything tapped since the page was made; it stays after it was sent. */
  const [mine, setMine] = useState<ReadonlyMap<string, LocalPain>>(new Map());

  const reports = useMemo(() => liveReports(server, new Map([...waiting(outbox.items), ...mine])), [server, outbox.items, mine]);
  const find = useCallback(
    (exercise: ViewExercise, since: number | null) => painState(reports, exercise, { today, since }),
    [reports, today],
  );

  const keep = useCallback(
    (item: RecordItem, change: LocalPain) => {
      if (!client) return;
      setMine((all) => new Map(all).set(item.id, change && { ...all.get(item.id), ...change }));
      record(client, item);
    },
    [client],
  );

  const report = useCallback(
    (exercise: ViewExercise, day: { number: number; title: string }, level: PainLevel) => {
      if (!program) return;
      const at = Date.now();
      const draft: PainDraft = {
        id: recordId(),
        program,
        dayNumber: day.number,
        dayTitle: day.title,
        key: exerciseKey(exercise.libraryId, exercise.name),
        name: exercise.name,
        level,
        choice: null,
        words: null,
        at,
        day: localDay(at),
      };
      keep({ kind: "pain", id: draft.id, report: draft }, { draft });
    },
    [program, keep],
  );

  const change = useCallback(
    (old: PainReport, next: Partial<Pick<PainDraft, "level" | "choice" | "words">>) => {
      if (!program) return;
      const draft: PainDraft = {
        id: old.id,
        program: old.program ?? program,
        dayNumber: old.dayNumber,
        dayTitle: old.dayTitle,
        key: old.key,
        name: old.name,
        level: old.level,
        choice: old.choice,
        words: old.words,
        at: old.at,
        day: old.day,
        ...next,
      };
      keep({ kind: "pain", id: old.id, report: draft }, { draft });
    },
    [program, keep],
  );

  const remove = useCallback((old: PainReport) => keep({ kind: "gone", id: old.id }, null), [keep]);
  const fine = useCallback(
    (old: PainReport) => {
      const at = Date.now();
      keep({ kind: "fine", id: old.id, at }, { fineAt: at });
    },
    [keep],
  );

  const arrival = useCallback(
    (id: string): Arrival =>
      !outbox.items.some((i) => i.id === id) ? "sent" : outbox.stuck || !navigator.onLine ? "waiting" : "sending",
    [outbox],
  );

  return useMemo(
    () => ({ asks, reports, find, report, change, remove, fine, arrival }),
    [asks, reports, find, report, change, remove, fine, arrival],
  );
}
