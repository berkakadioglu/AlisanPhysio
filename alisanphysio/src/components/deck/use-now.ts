"use client";

import { useEffect, useState } from "react";

/** The time, renewed every `everyMs` while `active`. 0 until the first tick (the server has no clock to show). */
export function useNow(active: boolean, everyMs: number): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, everyMs);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [active, everyMs]);
  return now;
}
