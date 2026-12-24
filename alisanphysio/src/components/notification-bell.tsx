"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Bell, Megaphone, MessageSquareText, Video } from "lucide-react";
import { loadOwnNotifications, markNotificationsRead } from "@/app/dashboard/actions";
import { notificationLink, notificationText } from "@/lib/notification-text";
import type { Notification } from "@/lib/types";
import { useI18n } from "@/app/i18n-provider";

/** A stored notification's label, icon and colours; older kinds (sessions, height) read as "Other". */
function categoryOf(type: string): {
  labelKey: string;
  Icon: typeof Bell;
  chip: string;
} {
  if (type === "program_review")
    return {
      labelKey: "notif.cat.feedback",
      Icon: MessageSquareText,
      // Arbitrary-value refs to the CSS vars (both defined per-theme in
      // globals.css) — robust regardless of Tailwind theme-color registration.
      chip: "bg-[var(--warning-tint)] text-[var(--warning)]",
    };
  if (type === "pain_report") return { labelKey: "notif.cat.pain", Icon: Activity, chip: "bg-brand-tint text-brand" };
  if (type === "free_call") return { labelKey: "notif.cat.call", Icon: Video, chip: "bg-brand-tint text-brand" };
  return { labelKey: "notif.cat.other", Icon: Megaphone, chip: "bg-pill text-muted-foreground" };
}

export default function NotificationBell() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  function load(isCurrent: () => boolean = () => true) {
    loadOwnNotifications()
      .then((rows) => {
        if (isCurrent()) setItems(rows);
      })
      .catch(() => {});
  }

  // Fetch on mount.
  useEffect(() => {
    let active = true;
    load(() => active);
    return () => {
      active = false;
    };
  }, []);

  // Close the panel when clicking outside.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const unread = items.filter((n) => !n.read).length;

  async function markRead(ids: string[]) {
    if (ids.length === 0) return;
    setItems((prev) =>
      prev.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)),
    );
    await markNotificationsRead(ids).catch(() => {});
  }

  async function onItemClick(n: Notification) {
    if (!n.read) await markRead([n.id]);
    const link = notificationLink(n);
    if (link) {
      setOpen(false);
      router.push(link);
    }
  }

  async function markAll() {
    await markRead(items.filter((n) => !n.read).map((n) => n.id));
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label={t("notif.aria")}
        onClick={() => {
          setOpen((o) => !o);
          if (!open) load();
        }}
        className="relative flex size-11 items-center justify-center rounded-full text-muted-foreground transition hover:bg-pill hover:text-foreground"
      >
        <Bell className="h-5 w-5" strokeWidth={2} aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-solid px-1 text-[10px] font-bold leading-none text-brand-solid-fg">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed left-4 right-4 top-[4.5rem] z-50 w-auto overflow-hidden rounded-2xl border border-border bg-surface shadow-lift sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 sm:max-w-[calc(100vw-2rem)]">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="text-sm font-semibold text-foreground">
              {t("notif.title")}
            </span>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAll}
                className="text-xs font-medium text-brand-bright transition hover:text-brand-hover"
              >
                {t("notif.markAllRead")}
              </button>
            )}
          </div>

          <ul className="max-h-96 overflow-y-auto">
            {items.length === 0 ? (
              <li className="px-4 py-8 text-center text-sm text-subtle-foreground">
                {t("notif.empty")}
              </li>
            ) : (
              items.map((n) => {
                const text = notificationText(lang, n);
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => onItemClick(n)}
                      className={`flex w-full gap-2.5 border-b border-border/60 px-4 py-3 text-left transition last:border-0 hover:bg-pill/50 ${
                        n.read ? "" : "bg-brand-tint/40"
                      }`}
                    >
                      <span
                        aria-hidden
                        className={`mt-1.5 h-2 w-2 flex-none rounded-full ${
                          n.read ? "bg-transparent" : "bg-brand"
                        }`}
                      />
                      <span className="min-w-0 flex-1">
                        {(() => {
                          const { labelKey, Icon, chip } = categoryOf(n.type);
                          return (
                            <span
                              className={`mb-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${chip}`}
                            >
                              <Icon className="h-3 w-3" strokeWidth={2.25} aria-hidden />
                              {t(labelKey)}
                            </span>
                          );
                        })()}
                        <span className="block text-sm font-semibold text-foreground">
                          {text.title}
                        </span>
                        {text.body && (
                          <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                            {text.body}
                          </span>
                        )}
                        <span className="mt-1 block text-[11px] text-subtle-foreground">
                          {timeAgo(n.created_at, t)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function timeAgo(iso: string, t: (k: string, p?: Record<string, string | number>) => string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return t("notif.justNow");
  if (mins < 60) return t("notif.minutesAgo", { n: mins });
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t("notif.hoursAgo", { n: hrs });
  return t("notif.daysAgo", { n: Math.floor(hrs / 24) });
}
