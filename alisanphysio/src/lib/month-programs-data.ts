/** Reads what lib/month-programs needs. Every query names the client: staff can read all rows. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { inOrder, programOfMonth, type MonthProgram, type TakenMonth } from "@/lib/month-programs";
import { loadShareStates } from "@/lib/share-state";

type Row = { id: string; month_start_date: string; created_at: string; exercises: { count: number }[] };

/** One client's programs, all or those of one month, oldest first. */
export async function loadMonthPrograms(supabase: SupabaseClient, clientId: string, month?: string): Promise<MonthProgram[]> {
  const all = supabase.from("programs").select("id, month_start_date, created_at, exercises(count)").eq("kind", "client").eq("client_id", clientId);
  const { data, error } = await (month ? all.eq("month_start_date", month) : all).returns<Row[]>();
  if (error) throw new Error("Could not load the programs", { cause: error });
  return (data ?? [])
    .map((row) => ({ id: row.id, monthStart: row.month_start_date, createdAt: row.created_at, days: row.exercises?.[0]?.count ?? 0 }))
    .sort(inOrder);
}

/** For the editor: the program each month has already, and whether its private link works. */
export async function loadTakenMonths(supabase: SupabaseClient, programs: readonly MonthProgram[]): Promise<TakenMonth[]> {
  const current = [...new Set(programs.map((p) => p.monthStart))].map((month) => programOfMonth(programs, month)!);
  const shares = await loadShareStates(supabase, current.map((p) => p.id));
  return current.map((p) => ({ id: p.id, month: p.monthStart, shared: Boolean(shares.get(p.id)?.enabled) }));
}
