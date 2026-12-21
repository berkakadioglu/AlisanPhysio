"use client";

/**
 * Which day is open lives in the address (`?day=2`, the day's NUMBER: ids
 * change on every Save). Opening a day is one step in the browser's history,
 * moving between its exercises is none, so the back arrow, the phone's back
 * gesture and the browser's back button all lead to the days. A link straight
 * to a day gets the days put under it.
 */
import { useCallback, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { dayParamFor, openDayFromParam } from "@/lib/share-link";

/** On the history entry of an open day whose previous entry is the days. */
const MARK = "twaDay";

function address(dayIndex: number | null): string {
  const url = new URL(window.location.href);
  if (dayIndex === null) url.searchParams.delete("day");
  else url.searchParams.set("day", dayParamFor(dayIndex));
  return url.toString();
}

const marked = () => Boolean((window.history.state as Record<string, unknown> | null)?.[MARK]);

export function useOpenDay(count: number): { open: number | null; openDay: (dayIndex: number) => void; closeDay: () => void } {
  const open = openDayFromParam(useSearchParams().get("day"), count);

  useEffect(() => {
    if (open === null || marked()) return;
    // Next's own state goes into both entries: it already knows this address
    // (so it is not told again), and going back is its business. Without that
    // state it ignores the step back, and the day would stay open.
    const state = window.history.state as Record<string, unknown> | null;
    window.history.replaceState(state, "", address(null));
    window.history.pushState({ ...state, [MARK]: true }, "", address(open));
  }, [open]);

  const openDay = useCallback((dayIndex: number) => {
    window.history.pushState({ [MARK]: true }, "", address(dayIndex));
  }, []);

  const closeDay = useCallback(() => {
    if (marked()) window.history.back();
    else window.history.replaceState(null, "", address(null));
  }, []);

  return { open, openDay, closeDay };
}
