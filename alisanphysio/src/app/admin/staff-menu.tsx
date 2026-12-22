"use client";

/** Behind the menu button: his own exercises, language, appearance, fresh data, signing out. */
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, LogOut, Menu, RotateCw } from "lucide-react";
import { signOut } from "@/app/dashboard/actions";
import { AppearanceRow, LanguageRow, MENU_ROW, MENU_TAP } from "@/components/menu-rows";
import Sheet from "@/components/sheet";
import { t, type Lang } from "@/lib/i18n";

export default function StaffMenu({ lang }: { lang: Lang }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const row = `${MENU_ROW} ${MENU_TAP}`;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t(lang, "staff.menu")}
        onClick={() => setOpen(true)}
        className="grid size-11 place-items-center rounded-full text-muted-foreground transition hover:bg-pill hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"
        data-twa-staff-menu
      >
        <Menu aria-hidden className="size-[22px]" />
      </button>
      {open && (
        <Sheet title={t(lang, "staff.menu")} closeLabel={t(lang, "deck.close")} onClose={() => setOpen(false)}>
          <Link href="/dashboard" className={row}>
            <span className="flex-1">{t(lang, "staff.own")}</span>
            <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
          </Link>
          <LanguageRow lang={lang} />
          <AppearanceRow lang={lang} />
          <button type="button" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())} className={row}>
            <span className="flex-1">{t(lang, "admin.refresh")}</span>
            <RotateCw aria-hidden className={`size-5 text-muted-foreground ${refreshing ? "animate-spin motion-reduce:animate-none" : ""}`} />
          </button>
          <form action={signOut}>
            <button type="submit" className={row}>
              <span className="flex-1">{t(lang, "common.signOut")}</span>
              <LogOut aria-hidden className="size-5 text-muted-foreground" />
            </button>
          </form>
        </Sheet>
      )}
    </>
  );
}
