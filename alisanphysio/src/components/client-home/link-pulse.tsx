"use client";

/** Inside a <Link>: it breathes while the next page is on its way, so a slow connection never looks like a dead button. */
import type { ReactNode } from "react";
import { useLinkStatus } from "next/link";

export default function LinkPulse({ className = "", children }: { className?: string; children: ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span aria-busy={pending || undefined} className={`${className} ${pending ? "animate-pulse motion-reduce:animate-none motion-reduce:opacity-60" : ""}`}>
      {children}
    </span>
  );
}
