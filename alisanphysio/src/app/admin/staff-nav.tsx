"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Apple, CalendarDays, ChevronDown, Dumbbell } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";

const LIBRARY = [
  { href: "/admin/programs", key: "nav.savedDays", Icon: CalendarDays },
  { href: "/admin/library", key: "nav.exercises", Icon: Dumbbell },
  { href: "/admin/food-library", key: "nav.food", Icon: Apple },
];
const MENU_WIDTH = 270;

const within = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

const ITEM =
  "relative flex min-h-11 flex-none items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-[15px] max-[380px]:px-2 max-[380px]:text-[14px] font-semibold transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand lg:px-4";
const look = (active: boolean) => `${ITEM} ${active ? "bg-pill text-foreground" : "text-muted-foreground"}`;

function Count({ lang, n }: { lang: Lang; n: number }) {
  if (n === 0) return null;
  return (
    // On a phone it sits on the corner of the word, so that all four fit side by side.
    <span className="inline-flex h-[21px] min-w-[21px] items-center justify-center rounded-full bg-brand-solid px-1.5 text-[13px] font-bold tabular-nums text-brand-solid-fg max-md:absolute max-md:-right-1 max-md:top-0 max-md:h-[18px] max-md:min-w-[18px] max-md:px-1 max-md:text-[11px]">
      <span aria-hidden>{n > 99 ? "99+" : n}</span>
      <span className="sr-only">{t(lang, "nav.newCount", { n })}</span>
    </span>
  );
}

export default function StaffNav({
  lang,
  pain,
  requests,
  requestsHref,
}: {
  lang: Lang;
  /** Pain reports he has not opened. */
  pain: number;
  /** New assessments and coming free calls together. */
  requests: number;
  requestsHref: string;
}) {
  const pathname = usePathname();
  const current = (active: boolean) => ({ "aria-current": active ? ("page" as const) : undefined, className: look(active) });
  return (
    <nav
      aria-label={t(lang, "staff.menu")}
      className="order-1 -mx-2.5 flex w-[calc(100%+1.25rem)] justify-between overflow-x-auto [scrollbar-width:none] md:order-none md:mx-0 md:w-auto md:gap-1 [&::-webkit-scrollbar]:hidden"
      data-twa-staff-nav
    >
      <Link href="/admin" {...current(pathname === "/admin" || within(pathname, "/admin/clients"))}>
        {t(lang, "nav.programs")}
      </Link>
      <Link href="/admin/pain-reports" {...current(within(pathname, "/admin/pain-reports"))}>
        {t(lang, "nav.painReports")}
        <Count lang={lang} n={pain} />
      </Link>
      <LibraryMenu lang={lang} pathname={pathname} />
      <Link href={requestsHref} {...current(within(pathname, "/admin/requests") || within(pathname, "/admin/fms"))}>
        {t(lang, "requests.nav")}
        <Count lang={lang} n={requests} />
      </Link>
    </nav>
  );
}

/** Saved days and catalogue, exercises, food. */
function LibraryMenu({ lang, pathname }: { lang: Lang; pathname: string }) {
  /** Where the list hangs: the row it belongs to scrolls sideways and would cut it off. */
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = place !== null;
  const active = LIBRARY.some(({ href }) => within(pathname, href));

  useEffect(() => {
    if (!open) return;
    const close = () => setPlace(null);
    const onDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, { passive: true });
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function toggle() {
    if (open || !button.current) return setPlace(null);
    const at = button.current.getBoundingClientRect();
    setPlace({ top: at.bottom + 6, left: Math.max(12, Math.min(at.left, window.innerWidth - MENU_WIDTH - 12)) });
  }

  return (
    <div ref={ref} className="flex-none">
      <button ref={button} type="button" onClick={toggle} aria-expanded={open} className={look(active || open)} data-twa-library>
        {t(lang, "nav.library")}
        <ChevronDown aria-hidden className={`-mr-1 size-4 transition motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </button>
      {place && (
        <ul
          style={{ top: place.top, left: place.left, width: MENU_WIDTH }}
          className="fixed z-50 overflow-hidden rounded-2xl border border-border bg-surface p-1.5 shadow-lift"
        >
          {LIBRARY.map(({ href, key, Icon }) => (
            <li key={href}>
              <Link
                href={href}
                onClick={() => setPlace(null)}
                aria-current={within(pathname, href) ? "page" : undefined}
                className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold text-foreground transition hover:bg-pill focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand ${
                  within(pathname, href) ? "bg-pill" : ""
                }`}
              >
                <Icon aria-hidden className="size-5 flex-none text-muted-foreground" />
                {t(lang, key)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
