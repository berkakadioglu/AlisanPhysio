"use client";

/**
 * A page that stays open grows old: Alişan answered, or wrote a new program.
 * When the client comes back to it (another app, a locked phone), the server is
 * asked for it again, at most once a minute. Everything that is open or typed
 * stays: only what the server says is new.
 */
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

const ADDRESS = "/dashboard/records";
export const FRESH_FOR_MS = 60_000;

/** Is it time to ask again? Pure. */
export const isOld = (askedAt: number, now: number): boolean => now - askedAt >= FRESH_FOR_MS || now < askedAt;

export function useFresh(active: boolean): void {
  const router = useRouter();
  const askedAt = useRef(0);
  useEffect(() => {
    if (!active) return;
    askedAt.current = Date.now();
    let gone = false;
    async function ask() {
      if (document.visibilityState !== "visible" || !navigator.onLine || !isOld(askedAt.current, Date.now())) return;
      const before = askedAt.current;
      askedAt.current = Date.now();
      // A refresh that finds no server, or nobody signed in, takes the page away: a small question goes first.
      const there = await fetch(ADDRESS, { cache: "no-store", redirect: "manual" }).then(
        (response) => response.status === 204,
        () => false,
      );
      if (gone) return;
      if (there) router.refresh();
      else askedAt.current = before;
    }
    const onVisible = () => void ask();
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) void ask();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onShow);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onShow);
    };
  }, [active, router]);
}
