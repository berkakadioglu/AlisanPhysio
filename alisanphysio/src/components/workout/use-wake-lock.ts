"use client";

/**
 * Keeps the phone's screen on while a workout runs in the open deck (Screen
 * Wake Lock). `requestWakeLock()` must be called synchronously inside the tap
 * that starts it (before any await), so the browser still sees the tap. The
 * lock drops by itself when the page is hidden, so it is requested again on
 * visibilitychange → visible while `active`; released when `active` ends
 * (Finish, a paused stopwatch, back to the days) and on unmount.
 * Feature-detected and silent: a missing API or a refusal only means the
 * screen may dim.
 */
import { useCallback, useEffect, useRef } from "react";

export function useWakeLock(active: boolean) {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const pendingRef = useRef(false);
  /** Whether a lock is wanted right now (a late grant after Finish is released at once). */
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

  // A running workout can come back with no tap (iOS reloads a tab that was in
  // the background and the session resumes from storage), and WebKit may
  // refuse the visibilitychange request above because it is not inside a
  // gesture. So while a workout runs, any pointerdown anywhere on the page
  // asks again, synchronously in that event (capture phase, so a control that
  // stops the event can't swallow it). requestWakeLock's own guards keep it to
  // one request in flight and none while a lock is held.
  useEffect(() => {
    if (!active) return;
    const onPointerDown = () => requestWakeLock();
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [active, requestWakeLock]);

  useEffect(() => {
    if (!active) releaseWakeLock();
  }, [active, releaseWakeLock]);

  useEffect(() => releaseWakeLock, [releaseWakeLock]);

  return { requestWakeLock, releaseWakeLock };
}
