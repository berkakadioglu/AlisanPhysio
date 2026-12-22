import Link from "next/link";
import NotificationBell from "@/components/notification-bell";
import { BRAND_NAME } from "@/lib/constants";
import { getLang } from "@/lib/i18n-server";
import { staffCounts } from "@/lib/staff-counts";
import StaffMenu from "./staff-menu";
import StaffNav from "./staff-nav";

/**
 * The top of every staff page: Programs (the shelf), Pain reports, Library and
 * Requests, with the bell and the menu (own exercises, language, appearance,
 * signing out). On a phone the four stand in a row of their own.
 */
export default async function AdminHeader() {
  const [lang, { admin, pain, forms, calls }] = await Promise.all([getLang(), staffCounts()]);
  return (
    <header className="border-b border-border bg-surface shadow-soft" data-twa-staff-header>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 px-4 py-1.5 sm:px-6 md:flex-nowrap md:py-2.5">
        <Link
          href="/admin"
          className="flex min-h-11 flex-1 items-center whitespace-nowrap rounded-lg font-display text-lg font-extrabold tracking-tight text-foreground focus-visible:outline-2 focus-visible:outline-brand"
        >
          {BRAND_NAME}
        </Link>
        <StaffNav lang={lang} pain={pain} requests={forms + calls} requestsHref={admin ? "/admin/requests" : "/admin/fms"} />
        <div className="flex items-center gap-1">
          <NotificationBell />
          <StaffMenu lang={lang} />
        </div>
      </div>
    </header>
  );
}
