/** Body measurements: the newest values, what changed, and how they read. Pure. */
import type { Lang } from "@/lib/i18n";
import type { Measurement } from "@/lib/types";
import { dayAndMonth } from "@/lib/week";

/** In the order they are read. */
export const MEASURES = ["weight_kg", "waist_cm", "hip_cm", "chest_cm", "arm_cm"] as const;
export type Measure = (typeof MEASURES)[number];

export interface LatestMeasure {
  key: Measure;
  value: number;
  /** Since the measurement before; null when that one did not have it. */
  change: number | null;
  /** When it was measured, if not with the newest ones. */
  on: string | null;
}
export interface Latest {
  date: string;
  /** The measurement before. */
  since: string | null;
  rows: LatestMeasure[];
}

const newestFirst = (a: Measurement, b: Measurement): number =>
  b.measured_on.localeCompare(a.measured_on) || b.created_at.localeCompare(a.created_at);

/** Null without any measurement. What was never measured is not listed. */
export function latestMeasurements(measurements: readonly Measurement[]): Latest | null {
  const [newest, before, ...older] = [...measurements].sort(newestFirst);
  if (!newest) return null;
  const rows = MEASURES.flatMap((key): LatestMeasure[] => {
    const value = newest[key];
    if (value != null) {
      const then = before?.[key];
      return [{ key, value, change: then == null ? null : Math.round((value - then) * 10) / 10, on: null }];
    }
    const known = [before, ...older].find((m) => m?.[key] != null);
    return known ? [{ key, value: known[key]!, change: null, on: known.measured_on }] : [];
  });
  return { date: newest.measured_on, since: before?.measured_on ?? null, rows };
}

export const numberText = (lang: Lang, value: number): string =>
  new Intl.NumberFormat(lang === "tr" ? "tr-TR" : "en-US", { maximumFractionDigits: 1 }).format(value);

/** "−1", "0", "+1.5" with a real minus sign. */
export const changeText = (lang: Lang, change: number): string =>
  `${change > 0 ? "+" : change < 0 ? "−" : ""}${numberText(lang, Math.abs(change))}`;

/** "1 December", with the year when it is another one. */
export const measuredOn = (lang: Lang, day: string, today: string): string =>
  day.slice(0, 4) === today.slice(0, 4) ? dayAndMonth(lang, day) : `${dayAndMonth(lang, day)} ${day.slice(0, 4)}`;
