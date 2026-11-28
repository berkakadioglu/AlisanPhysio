"use client";

/**
 * Keeps the phone's screen on while the workout is open (Screen Wake Lock).
 * `requestWakeLock()` must be called synchronously inside the Start /
 * Continue click handlers (before any await), so the browser still sees the
 * tap. The lock drops by itself when the page is hidden, so it is requested
 * again on visibilitychange → visible while `active`; released on close and
 * on unmount. Feature-detected and silent: a missing API or a refusal only
 * means the screen may dim.
 */
import { useCallback, useEffect, useRef } from "react";

/** The overlay's root (workout-overlay.tsx renders `data-twa-workout` on it). */
export const WORKOUT_OVERLAY_SELECTOR = "[data-twa-workout]";

export function useWakeLock(active: boolean) {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const pendingRef = useRef(false);
  /** Whether a lock is wanted right now (a late grant after close is released at once). */
  const wantedRef = useRef(false);

  const requestWakeLock = useCallback(() => {
    wantedRef.current = true;
    try {
      if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
      const lock = navigator.wakeLock;
      if (!lock || typeof lock.request !== "function") return;
      if (pendingRef.current || (sentinelRef.current && !sentinelRef.current.released)) return;
      pendingRef.current = true;
      lock
        .request("screen")
        .then((sentinel) => {
          pendingRef.current = false;
          if (!wantedRef.current) {
            sentinel.release().catch(() => {});
            return;
          }
          sentinelRef.current = sentinel;
        })
        .catch(() => {
          pendingRef.current = false;
        });
    } catch {
      pendingRef.current = false;
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    wantedRef.current = false;
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    if (!sentinel) return;
    try {
      sentinel.release().catch(() => {});
    } catch {
      /* already gone */
    }
  }, []);

  // The browser drops the lock when the page is hidden: take it again on return.
  useEffect(() => {
    if (!active) return;
    const onVisibility = () => {
      if (document.visibilityState === "visible") requestWakeLock();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [active, requestWakeLock]);

  // iOS often reloads a tab that was in the background, so the workout can
  // reopen from ?workout=1 with no tap, and WebKit may refuse the
  // visibilitychange request above because it is not inside a gesture. So
  // while the workout is open and no lock is held (never granted, released or
  // refused) and none is pending, the next pointerdown inside the overlay asks
  // again, synchronously in that event (capture phase, so a button that stops
  // the event can't swallow it). requestWakeLock's own guards keep it to one
  // request in flight and none while a lock is held.
  useEffect(() => {
    if (!active) return;
    const onPointerDown = (event: Event) => {
      const target = event.target as Element | null;
      if (!target || typeof target.closest !== "function" || !target.closest(WORKOUT_OVERLAY_SELECTOR)) return;
      requestWakeLock();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [active, requestWakeLock]);

  useEffect(() => releaseWakeLock, [releaseWakeLock]);

  return { requestWakeLock, releaseWakeLock };
}
