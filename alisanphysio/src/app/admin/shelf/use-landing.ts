"use client";

/**
 * A program was written since the shelf was last open: its cover flies from
 * where it stood to "Ready" and gets its colours back, once. This tab
 * remembers only ids and places. With reduced motion it is simply there.
 */
import { useLayoutEffect, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { landedIds, monthValue, parseSeen, type Seen } from "@/lib/shelf";

const KEY = "twa-shelf";
const EASE = "cubic-bezier(0.2, 0.9, 0.25, 1)";

function read(): Seen | null {
  try {
    return parseSeen(sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}

function write(seen: Seen): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    // Without storage nothing flies.
  }
}

const covers = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-twa-cover]")];
const place = (el: HTMLElement): [number, number, number, number] => {
  const at = el.getBoundingClientRect();
  return [at.left + scrollX, at.top + scrollY, at.width, at.height].map(Math.round) as [number, number, number, number];
};

function remember(root: HTMLElement, month: string): void {
  write({
    month,
    width: innerWidth,
    covers: Object.fromEntries(covers(root).flatMap((el) => (el.dataset.twaTodo === undefined ? [] : [[el.dataset.twaCover!, place(el)]]))),
  });
}

function fly(root: HTMLElement, seen: Seen, landed: readonly string[]): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const el of covers(root)) {
    const id = el.dataset.twaCover!;
    const mine = landed.includes(id);
    const before = seen.covers[id];
    if (!before) continue;
    // The month may still be sliding in.
    for (const animation of el.getAnimations()) animation.cancel();
    const now = place(el);
    const moved = before.some((n, i) => Math.abs(n - now[i]) > 2);
    if (seen.width === innerWidth && moved && before[2] > 0) {
      if (mine) el.style.zIndex = "5";
      el.animate(
        [
          {
            transformOrigin: "0 0",
            transform: `translate(${before[0] - now[0]}px, ${before[1] - now[1]}px) scale(${before[2] / now[2]}, ${before[3] / now[3]})`,
          },
          { transformOrigin: "0 0", transform: "none" },
        ],
        { duration: mine ? 720 : 460, easing: EASE, fill: "backwards" },
      ).onfinish = () => el.style.removeProperty("z-index");
    }
    if (mine) {
      el.querySelector("img")?.animate([{ filter: "grayscale(1) brightness(0.66)" }, { filter: "none" }], {
        duration: 700,
        delay: 420,
        easing: "ease-out",
        fill: "backwards",
      });
    }
  }
}

export function useLanding({
  root,
  month,
  chosen,
  written,
}: {
  root: RefObject<HTMLElement | null>;
  month: string;
  /** The month stands in the address. */
  chosen: boolean;
  /** Who has a program, for each month of the pills. */
  written: Readonly<Record<string, readonly string[]>>;
}): void {
  const router = useRouter();
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const seen = read();
    // The last one was written, so another month would open: first show it land.
    if (seen && !chosen && seen.month !== month && landedIds(seen, seen.month, written[seen.month] ?? []).length > 0) {
      router.replace(`/admin?month=${monthValue(seen.month)}`, { scroll: false });
      return;
    }
    const landed = landedIds(seen, month, written[month] ?? []);
    if (seen && landed.length > 0) {
      covers(el)
        .find((c) => c.dataset.twaCover === landed[0])
        ?.scrollIntoView({ block: "nearest" });
      fly(el, seen, landed);
    }
    remember(el, month);
    const again = () => remember(el, month);
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, [root, month, chosen, written, router]);
}
