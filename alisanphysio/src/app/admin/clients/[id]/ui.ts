/** Shared button styles of the client page (tokens only, 44 px targets). */

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";

/** Solid ink: text on bg-brand-solid is always text-brand-solid-fg. */
export const primaryButton = `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-brand-solid px-4 text-sm font-semibold text-brand-solid-fg shadow-soft transition hover:bg-brand-solid-hover ${focusRing}`;

/** White (surface) button with a hairline. */
export const secondaryButton = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition hover:border-brand/40 ${focusRing}`;

/** Square icon-only button (the ⋯ triggers). */
export const iconButton = `flex h-11 w-11 flex-none items-center justify-center rounded-xl border border-border bg-surface text-foreground shadow-sm transition hover:border-brand/40 aria-expanded:border-foreground ${focusRing}`;

/** A khaki text link with a 44 px target. */
export const textLink = `inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand underline-offset-2 hover:underline ${focusRing}`;

/** Eyebrow / section label. */
export const sectionLabel = "text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground";

/** Count pill next to a section label. */
export const countPill = "rounded-full bg-pill px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground";
