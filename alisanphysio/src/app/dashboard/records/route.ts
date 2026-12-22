import {
  isFuture,
  isMissing,
  isUuid,
  painChanges,
  painInsert,
  recordFrom,
  recordKey,
  RECORDS_PER_SEND,
  refusal,
  workoutRow,
  type DbError,
  type RecordItem,
} from "@/lib/records";
import { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

const DUPLICATE = "23505";
const BODY_MAX = 1_500_000;

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** One item with the client's own session: RLS decides, and every row names them. */
async function write(db: Db, clientId: string, item: RecordItem): Promise<DbError | null> {
  switch (item.kind) {
    case "workout": {
      const { error } = await db.from("workouts").insert(workoutRow(clientId, item));
      return error?.code === DUPLICATE ? null : error;
    }
    case "open": {
      const { error } = await db.from("program_opens").insert({ client_id: clientId, program_id: item.program, local_date: item.day });
      return error?.code === DUPLICATE ? null : error;
    }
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

/**
 * The waiting list of a client's phone (lib/outbox). A plain request and not a
 * server action: it never touches the page that is open, and it may still be on
 * its way when the page goes. Answers with what arrived (`arrived`), so the
 * phone keeps the rest; what the database will never take counts as arrived.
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
  for (const raw of body.items.slice(0, RECORDS_PER_SEND)) {
    const item = recordFrom(raw);
    if (!item || isFuture(item, Date.now())) {
      const o = raw as { kind?: unknown; id?: unknown } | null;
      if (typeof o?.kind === "string" && typeof o.id === "string") arrived.push(`${o.kind}:${o.id}`);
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
  return answer({ arrived });
}
