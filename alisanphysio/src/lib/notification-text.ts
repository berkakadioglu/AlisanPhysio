/** What a notification says in the reader's language: from its facts where it has them, else as it was stored. */
import { bookingWhen } from "@/lib/fms";
import { t, type Lang } from "@/lib/i18n";
import { PAIN_LEVELS } from "@/lib/pain";
import { isUuid } from "@/lib/records";
import type { Notification } from "@/lib/types";

const word = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function notificationText(lang: Lang, n: Pick<Notification, "type" | "title" | "body" | "params">): { title: string; body: string | null } {
  if (n.type === "pain_report") {
    const name = word(n.params?.client_name);
    const exercise = word(n.params?.exercise) || n.title;
    const level = PAIN_LEVELS.find((l) => l === n.params?.level);
    return {
      title: name ? t(lang, "notif.pain", { name }) : t(lang, "notif.cat.pain"),
      body: level ? `${exercise}, ${t(lang, `pain.${level}.low`)}` : exercise,
    };
  }
  if (n.type === "free_call") {
    const at = word(n.params?.starts_at);
    // In the reader's own time zone: Alişan reads it where he is.
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return { title: t(lang, "notif.call", { name: word(n.params?.name) || n.title }), body: Number.isFinite(Date.parse(at)) ? bookingWhen(at, zone, lang, "long") : null };
  }
  return { title: n.title, body: n.body };
}

/** Where a tap leads. */
export function notificationLink(n: Pick<Notification, "type" | "link" | "params">): string | null {
  if (n.type === "pain_report") return `/admin/pain-reports${isUuid(n.params?.report_id) ? `?report=${n.params.report_id}` : ""}`;
  if (n.type === "free_call") return `/admin/fms${isUuid(n.params?.booking_id) ? `#booking-${n.params.booking_id}` : ""}`;
  return n.link;
}
