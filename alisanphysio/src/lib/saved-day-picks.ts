import { isProgramId } from "@/lib/catalog-programs";
import type { EditorDay } from "@/lib/program-editor-model";
import { savedDayToEditorDay } from "@/lib/saved-days";
import type { TemplateWithExercises } from "@/lib/types";

/**
 * The multi-select of saved days behind "New programme → build it from saved
 * days" and the editor's "Insert saved days…". Pure, so the page, the dialog
 * and the Node tests share one rule: the order days are picked in is the day
 * order; a blank day is its own entry (`id: null`).
 */
export interface DayPick {
  key: string;
  /** The saved day, or null for a blank day. */
  id: string | null;
}

/** The URL token of a blank day in `?days=`. */
export const BLANK_TOKEN = "blank";
/** No programme needs more days than this; a longer list is cut. */
const MAX_DAYS = 31;

let seq = 0;
const nextKey = () => `pick-${++seq}`;

/** Pick a saved day (it becomes the last day), or unpick it when it is already picked. */
export function togglePick(picks: readonly DayPick[], id: string): DayPick[] {
  const at = picks.findIndex((p) => p.id === id);
  if (at >= 0) return picks.filter((_, i) => i !== at);
  return [...picks, { key: nextKey(), id }];
}

export function addBlankPick(picks: readonly DayPick[]): DayPick[] {
  return [...picks, { key: nextKey(), id: null }];
}

export function removePick(picks: readonly DayPick[], index: number): DayPick[] {
  return picks.filter((_, i) => i !== index);
}

/** Move one pick up (-1) or down (+1). Returns the SAME array when it cannot move. */
export function movePick(picks: readonly DayPick[], index: number, dir: -1 | 1): DayPick[] {
  const to = index + dir;
  if (index < 0 || index >= picks.length || to < 0 || to >= picks.length) return picks as DayPick[];
  const next = picks.slice();
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** 1-based day number of a picked saved day, or null when it isn't picked. */
export function pickNumber(picks: readonly DayPick[], id: string): number | null {
  const at = picks.findIndex((p) => p.id === id);
  return at >= 0 ? at + 1 : null;
}

/** `?days=` for the editor: saved-day ids and "blank", in order. Ids only, never names. */
export function picksToParam(picks: readonly DayPick[]): string {
  return picks.map((p) => p.id ?? BLANK_TOKEN).join(",");
}

/** Read `?days=` back: valid ids and "blank" only, in order, capped. */
export function parseDaysParam(param: string | string[] | undefined): string[] {
  const raw = Array.isArray(param) ? param[0] : param;
  if (typeof raw !== "string" || raw === "") return [];
  return raw
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token === BLANK_TOKEN || isProgramId(token))
    .slice(0, MAX_DAYS);
}

/**
 * The editor's starting days for `?days=`: a deep copy of each live saved day
 * (savedDayToEditorDay) and an empty day for each "blank", in order. Saved
 * days that no longer exist (or are deleted) are skipped and counted.
 */
export function daysFromPicks(
  tokens: readonly string[],
  savedDays: readonly TemplateWithExercises[],
): { days: EditorDay[]; missing: number } {
  const live = new Map(savedDays.filter((d) => !d.deleted_at).map((d) => [d.id, d]));
  const days: EditorDay[] = [];
  let missing = 0;
  for (const token of tokens) {
    if (token === BLANK_TOKEN) {
      days.push({ title: "", sourceTemplateLabel: null, sourceTemplateId: null, exercises: [] });
      continue;
    }
    const tpl = live.get(token);
    if (tpl) days.push(savedDayToEditorDay(tpl));
    else missing++;
  }
  return { days, missing };
}
