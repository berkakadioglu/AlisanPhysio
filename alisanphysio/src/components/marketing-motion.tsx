"use client";

import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import type { Lang } from "@/lib/i18n";

const REVEAL_SETTLE_MS = 1800;

function isWithinViewport(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  return (
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < window.innerHeight &&
    rect.left < window.innerWidth
  );
}

/** Reveals the [data-twa-reveal] parts of /assessment as they scroll into view. */
export default function MarketingMotion({ lang }: { lang: Lang }) {
  const pathname = usePathname();

  useLayoutEffect(() => {
    const root = document.querySelector<HTMLElement>(".twa");
    if (!root) return;
    const html = document.documentElement;
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reduceMotion = motionQuery.matches;
    const revealItems = new Set<HTMLElement>();
    const revealFrames = new Set<number>();
    const revealTimeouts = new Set<number>();
    let readyFrame = 0;
    let disposed = false;
    let failedOpen = false;
    let motionDisabled = false;
    let revealObserver: IntersectionObserver | null = null;
    let mutationObserver: MutationObserver | null = null;
    let handleMotionPreference: ((event: MediaQueryListEvent) => void) | null =
      null;

    const showEverything = (markFallback = false) => {
      if (markFallback) {
        failedOpen = true;
        html.classList.add("twa-motion-fallback");
      }
      delete html.dataset.twaMotionReady;
      html.classList.remove("twa-motion-enabled");
      root.classList.remove("twa-motion-ready");
      revealFrames.forEach((frame) => window.cancelAnimationFrame(frame));
      revealFrames.clear();
      revealTimeouts.forEach((timeout) => window.clearTimeout(timeout));
      revealTimeouts.clear();
      root
        .querySelectorAll<HTMLElement>("[data-twa-reveal]")
        .forEach((item) => {
          item.classList.remove("twa-reveal-armed");
          item.classList.add("is-visible");
        });
    };

    const stopObservers = () => {
      revealObserver?.disconnect();
      mutationObserver?.disconnect();
    };

    const failOpen = () => {
      if (failedOpen || disposed) return;
      stopObservers();
      showEverything(true);
    };

    if (
      reduceMotion ||
      html.classList.contains("twa-motion-fallback") ||
      !("IntersectionObserver" in window) ||
      !("MutationObserver" in window)
    ) {
      showEverything();
      return;
    }

    const reveal = (item: HTMLElement) => {
      if (
        disposed ||
        failedOpen ||
        motionDisabled ||
        item.classList.contains("is-visible")
      ) {
        return;
      }

      // Only a node the runtime has registered can ever be hidden. If the
      // following frame stalls, this per-node watchdog removes the armed state.
      item.classList.add("twa-reveal-armed");
      const timeout = window.setTimeout(() => {
        revealTimeouts.delete(timeout);
        item.classList.remove("twa-reveal-armed");
        item.classList.add("is-visible");
      }, 700);
      revealTimeouts.add(timeout);

      const frame = window.requestAnimationFrame(() => {
        revealFrames.delete(frame);
        if (disposed || failedOpen) return;
        window.clearTimeout(timeout);
        revealTimeouts.delete(timeout);
        item.classList.add("is-visible");

        // The armed class exists only for the finite animation window. Once
        // that window closes, remove every hidden starting-state selector so
        // canceled CSS animations cannot strand nested headline parts.
        const settleTimeout = window.setTimeout(() => {
          revealTimeouts.delete(settleTimeout);
          item.classList.remove("twa-reveal-armed");
        }, REVEAL_SETTLE_MS);
        revealTimeouts.add(settleTimeout);
      });
      revealFrames.add(frame);
    };

    const registerReveal = (item: HTMLElement) => {
      if (revealItems.has(item)) return;
      revealItems.add(item);
      if (item.classList.contains("is-visible")) return;

      const rect = item.getBoundingClientRect();
      if (rect.bottom <= 0) {
        item.classList.add("is-visible");
      } else if (isWithinViewport(item)) {
        reveal(item);
      } else {
        // Offscreen content stays visible by default until the observer says it
        // is time to animate. A failed observer can therefore never blank it.
        revealObserver?.observe(item);
      }
    };

    const registerTree = (tree: HTMLElement) => {
      if (tree.matches("[data-twa-reveal]")) registerReveal(tree);
      tree
        .querySelectorAll<HTMLElement>("[data-twa-reveal]")
        .forEach(registerReveal);
    };

    try {
      revealObserver = new IntersectionObserver(
        (entries) => {
          try {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              revealObserver?.unobserve(entry.target);
              reveal(entry.target as HTMLElement);
            });
          } catch {
            failOpen();
          }
        },
        { rootMargin: "0px 0px 14%", threshold: 0 },
      );
      mutationObserver = new MutationObserver((records) => {
        try {
          records.forEach((record) => {
            record.addedNodes.forEach((node) => {
              if (node instanceof HTMLElement) registerTree(node);
            });
          });
        } catch {
          failOpen();
        }
      });
      mutationObserver.observe(root, { childList: true, subtree: true });
      registerTree(root);

      handleMotionPreference = (event: MediaQueryListEvent) => {
        if (!event.matches) return;
        motionDisabled = true;
        stopObservers();
        showEverything();
      };
      motionQuery.addEventListener("change", handleMotionPreference);

      // This class is a non-authoritative styling hook. The dataset flag is the
      // runtime-only readiness signal read by the inline watchdog.
      root.classList.add("twa-motion-ready");
      readyFrame = window.requestAnimationFrame(() => {
        if (
          !disposed &&
          !failedOpen &&
          !motionDisabled &&
          !html.classList.contains("twa-motion-fallback")
        ) {
          html.dataset.twaMotionReady = "true";
        }
      });

    } catch {
      failOpen();
    }

    return () => {
      disposed = true;
      window.cancelAnimationFrame(readyFrame);
      revealFrames.forEach((frame) => window.cancelAnimationFrame(frame));
      revealTimeouts.forEach((timeout) => window.clearTimeout(timeout));
      stopObservers();
      if (handleMotionPreference) {
        motionQuery.removeEventListener("change", handleMotionPreference);
      }
      revealItems.forEach((item) =>
        item.classList.remove("twa-reveal-armed"),
      );
      delete html.dataset.twaMotionReady;
      html.classList.remove("twa-motion-enabled");
      root.classList.remove("twa-motion-ready");
    };
  }, [lang, pathname]);

  return null;
}
