/**
 * What the public pages say to staff: how much waits for them today, each
 * number on its way to its own page. A zero is left out. Pure; site-viewer
 * counts it, for staff only.
 */
import type { Lang } from "@/lib/i18n";
import { MARKETING, marketingTemplate, marketingText } from "@/lib/marketing-content";
import { monthName } from "@/lib/week";

export interface StaffWaiting {
  /** The month the shelf opens on. */
  month: string;
  toWrite: number;
  pain: number;
  calls: number;
}

export interface WaitingItem {
  n: number;
  /** "to write for January" */
  words: string;
  href: string;
}

export function waitingItems(lang: Lang, waiting: StaffWaiting | null): WaitingItem[] {
  if (!waiting) return [];
  const copy = MARKETING.staff;
  const say = (words: Readonly<Record<Lang, string>>) => marketingTemplate(marketingText(lang, words), { month: monthName(lang, waiting.month) });
  return [
    { n: waiting.toWrite, words: say(copy.toWrite), href: "/admin" },
    { n: waiting.pain, words: say(waiting.pain === 1 ? copy.painOne : copy.pain), href: "/admin/pain-reports" },
    { n: waiting.calls, words: say(waiting.calls === 1 ? copy.callOne : copy.calls), href: "/admin/fms" },
  ].filter((item) => item.n > 0);
}

/** For one line in the phone's menu: "6 to write for January, 2 new pain reports". */
export function waitingLine(lang: Lang, waiting: StaffWaiting | null): string {
  const items = waitingItems(lang, waiting).slice(0, 2);
  if (items.length > 0) return items.map((item) => `${item.n} ${item.words}`).join(", ");
  return marketingText(lang, waiting ? MARKETING.staff.nothing : MARKETING.nav.menuCard.staff);
}
