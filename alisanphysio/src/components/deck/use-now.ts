"use client";

import { useEffect, useState } from "react";

/** The time, renewed every `everyMs` while `active`, and when the page comes back to the front. 0 until the first tick (the server has no clock to show). */
export function useNow(active: boolean, everyMs: number): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, everyMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [active, everyMs]);
  return now;
}
