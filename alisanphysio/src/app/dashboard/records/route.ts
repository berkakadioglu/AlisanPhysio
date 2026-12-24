import {
  accountWorkout,
  dailyRow,
  isFuture,
  isMissing,
  isUuid,
  painChanges,
  painInsert,
  recordFrom,
  recordKey,
  RECORDS_PER_SEND,
  refusal,
  RUNNING_COLUMNS,
  runningRow,
  workoutRow,
  type CopyAnswer,
  type DbError,
  type RecordItem,
  type RunningItem,
  type RunningRow,
} from "@/lib/records";
import { createClient } from "@/lib/supabase/server";
import { knowsVersion, readKept, sameWork, type AccountWorkout } from "@/lib/workout-keep";

type Db = Awaited<ReturnType<typeof createClient>>;

const DUPLICATE = "23505";
const BODY_MAX = 1_500_000;

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** One item with the client's own session: RLS decides, and every row names them. */
async function write(db: Db, clientId: string, item: Exclude<RecordItem, RunningItem>): Promise<DbError | null> {
  switch (item.kind) {
    case "workout": {
      const { error } = await db.from("workouts").insert(workoutRow(clientId, item));
      return error?.code === DUPLICATE ? null : error;
    }
    case "open": {
      const { error } = await db.from("program_opens").insert({ client_id: clientId, program_id: item.program, local_date: item.day });
      return error?.code === DUPLICATE ? null : error;
    }
    case "daily":
      // An older change is passed over by the database itself, without an error.
      return (await db.from("daily_checks").upsert(dailyRow(clientId, item.check), { onConflict: "client_id,local_date" })).error;
    case "pain": {
      // The change first: once the program is gone a new row is refused, but the old report still takes it.
      const change = await db.from("pain_reports").update(painChanges(item.report)).eq("id", item.id).eq("client_id", clientId).select("id");
      if (change.error || change.data.length > 0) return change.error;
      const { error } = await db.from("pain_reports").insert(painInsert(clientId, item.report));
      return error?.code === DUPLICATE ? null : error;
    }
    case "fine":
      return (
        await db.from("pain_reports").update({ fine_at: new Date(item.at).toISOString() }).eq("id", item.id).eq("client_id", clientId)
      ).error;
    case "gone":
      return (await db.from("pain_reports").delete().eq("id", item.id).eq("client_id", clientId)).error;
  }
}

/** What the account has of this workout is this phone's own, or was seen by it. */
function isKnown(copy: AccountWorkout, item: RunningItem): boolean {
  if (copy.changedAt !== item.at) return knowsVersion(item.known, copy.changedAt);
  const [there, here] = [readKept(copy.raw), item.state && readKept(JSON.stringify(item.state))];
  return !there || !here || sameWork(there, here);
}

/**
 * The copy of an unfinished workout. The database itself lets no older one
 * over a newer one and none back in once the workout is finished, without an
 * error: then no row comes back. Another phone's work is not written over but
 * handed to this one.
 */
async function writeCopy(db: Db, clientId: string, item: RunningItem): Promise<{ error: DbError } | { error: null; answer: CopyAnswer }> {
  const there = () =>
    db.from("running_workouts").select(RUNNING_COLUMNS).eq("id", item.id).eq("client_id", clientId).maybeSingle<RunningRow>();
  const other = (row: RunningRow) => ({ error: null, answer: { is: "other", copy: accountWorkout(row) } }) as const;

  const before = await there();
  if (before.error) return { error: before.error };
  if (before.data && !isKnown(accountWorkout(before.data), item)) return other(before.data);

  if (item.state === null) {
    const { error } = await db
      .from("running_workouts")
      .delete()
      .eq("id", item.id)
      .eq("client_id", clientId)
      .lte("changed_at", new Date(item.at).toISOString());
    return error ? { error } : { error, answer: { is: "saved" } };
  }
  const { data, error } = await db.from("running_workouts").upsert(runningRow(clientId, item), { onConflict: "id" }).select("id");
  if (error) return { error };
  if (data.length > 0) return { error, answer: { is: "saved" } };
  const now = await there();
  if (now.error) return { error: now.error };
  return now.data ? other(now.data) : { error: null, answer: { is: "finished" } };
}

/** "Are you there, and am I signed in?" (components/client-home/use-fresh). `proxy.ts` answers for somebody who is not. */
export function GET() {
  return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
}

/**
 * The waiting list of a client's phone (lib/outbox). A plain request and not a
 * server action: it never touches the page that is open, and it may still be on
 * its way when the page goes. Answers with what arrived (`arrived`), so the
 * phone keeps the rest; what the database will never take counts as arrived.
 * For the copy of an unfinished workout `copies` says what became of it: the
 * screen says "Saved" only then.
 * `proxy.ts` sends a signed-out phone to /login, which the phone reads as "later".
 */
export async function POST(request: Request) {
  // JSON only: another site cannot send that without being asked for permission first.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return answer({ error: "json" }, 415);
  const text = await request.text();
  if (text.length > BODY_MAX) return answer({ error: "size" }, 413);
  let body: { client?: unknown; items?: unknown };
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return answer({ error: "json" }, 400);
  }
  if (!body || !isUuid(body.client) || !Array.isArray(body.items)) return answer({ error: "shape" }, 400);

  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return answer({ error: "session" }, 401);
  // Somebody else signed in on this phone meanwhile: the list waits for its own client.
  if (user.id !== body.client) return answer({ error: "client" }, 409);

  const arrived: string[] = [];
  const copies: Record<string, CopyAnswer> = {};
  for (const raw of body.items.slice(0, RECORDS_PER_SEND)) {
    const item = recordFrom(raw);
    if (!item || isFuture(item, Date.now())) {
      const o = raw as { kind?: unknown; id?: unknown } | null;
      if (typeof o?.kind === "string" && typeof o.id === "string") {
        arrived.push(`${o.kind}:${o.id}`);
        if (o.kind === "running") copies[o.id] = { is: "none" };
      }
      continue;
    }
    if (item.kind === "running") {
      const { error, ...done } = await writeCopy(db, user.id, item);
      if (!error && "answer" in done) copies[item.id] = done.answer;
      else if (error && (isMissing(error) || refusal(error) === "never")) {
        // No place for it: the phone keeps it alone, and does not ask again and again.
        copies[item.id] = { is: "none" };
        if (!isMissing(error)) console.error("[records] refused", item.kind, error.code);
      } else console.error("[records] not saved", item.kind, error?.code);
      if (copies[item.id] && copies[item.id].is !== "other") arrived.push(recordKey(item));
      continue;
    }
    const error = await write(db, user.id, item);
    if (!error || refusal(error) === "never") {
      // Never the content: a report is health data.
      if (error) console.error("[records] refused", item.kind, error.code);
      arrived.push(recordKey(item));
    } else if (!isMissing(error)) {
      console.error("[records] not saved", item.kind, error.code);
    }
  }
  return answer({ arrived, copies });
}
