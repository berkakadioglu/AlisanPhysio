"use client";

/**
 * Rendered only while the profile has no time zone: the browser's is saved
 * once, so "today" and the month turn over where the client lives.
 */
import { useEffect } from "react";
import { saveTimeZone } from "@/app/dashboard/actions";
import { detectBrowserTimeZone } from "@/lib/scheduling";

export default function SaveTimeZone() {
  useEffect(() => {
    const zone = detectBrowserTimeZone();
    if (zone) saveTimeZone(zone).catch(() => {});
  }, []);
  return null;
}
