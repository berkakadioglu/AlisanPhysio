"use client";

import { useState } from "react";
import { MAX_SETS } from "./dose";

const SEGMENTS = [1, 2, 3, 4, 5] as const;

/**
 * The set count as one tap: a segmented 1 2 3 4 5 (aria-pressed buttons in a
 * group named by the visible "Sets" label; tapping the pressed one clears it)
 * plus a small "6+" field for more. While the field has focus it keeps what
 * is typed, so "12" can be entered through "1"; blank means "not specified".
 */
export default function SetsPicker({
  value,
  onChange,
  labelledBy,
  moreLabel,
}: {
  value: number | null;
  onChange: (sets: number | null) => void;
  /** id of the visible "Sets" label */
  labelledBy: string;
  /** Accessible name of the "6+" field ("More than 5 sets"). */
  moreLabel: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const more = value != null && value > SEGMENTS.length;
  const clamp = (n: number) => Math.min(MAX_SETS, Math.max(1, n));

  return (
    <div role="group" aria-labelledby={labelledBy} className="flex min-w-0 flex-wrap items-center gap-1.5">
      {/* An outline, not a border, so each segment stays a full 44px target. */}
      <div className="inline-flex h-11 flex-none overflow-hidden rounded-lg bg-surface shadow-sm outline outline-1 outline-border">
        {SEGMENTS.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            onClick={() => onChange(value === n ? null : n)}
            className="flex h-full w-11 items-center justify-center border-l border-border text-sm font-semibold tabular-nums text-muted-foreground transition first:border-l-0 hover:bg-pill hover:text-foreground focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40 aria-pressed:bg-brand-solid aria-pressed:text-brand-solid-fg aria-pressed:hover:bg-brand-solid-hover"
          >
            {n}
          </button>
        ))}
      </div>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        aria-label={moreLabel}
        placeholder="6+"
        value={draft ?? (more ? String(value) : "")}
        onFocus={() => setDraft(more ? String(value) : "")}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 2);
          setDraft(digits);
          const n = digits ? Number.parseInt(digits, 10) : NaN;
          if (Number.isFinite(n) && n >= 1) onChange(clamp(n));
          else if (more) onChange(null);
        }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          const next = clamp(e.key === "ArrowUp" ? (value ?? SEGMENTS.length) + 1 : (value ?? 2) - 1);
          setDraft(String(next));
          onChange(next);
        }}
        className={`h-11 w-14 flex-none rounded-lg border bg-surface text-center text-base font-semibold tabular-nums shadow-sm outline-none transition placeholder:font-medium placeholder:text-subtle-foreground focus-visible:border-brand/40 focus-visible:ring-2 focus-visible:ring-brand/15 sm:text-sm ${
          more ? "border-brand/50 text-brand" : "border-border text-foreground"
        }`}
      />
    </div>
  );
}
