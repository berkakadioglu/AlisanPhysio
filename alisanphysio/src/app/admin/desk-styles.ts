/** The buttons and headings of Alişan's own pages (the client page, the pain reports). */
const BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-[15px] font-bold transition active:scale-[.98] disabled:opacity-50 motion-reduce:transform-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
export const DESK_BUTTON = `${BUTTON} min-h-[50px] px-5 text-[16px]`;
export const DESK_QUIET = `${DESK_BUTTON} bg-pill text-foreground`;
export const DESK_MAIN = `${DESK_BUTTON} bg-brand-solid text-brand-solid-fg`;
/** Beside a row or a heading. */
const SMALL = `${BUTTON} min-h-11 flex-none px-4 text-[15px]`;
export const DESK_SMALL = `${SMALL} bg-pill text-foreground`;
/** The first one of a row of small ones. */
export const DESK_SMALL_MAIN = `${SMALL} bg-brand-solid text-brand-solid-fg`;
export const DESK_HEADING = "font-display text-lg font-extrabold leading-tight tracking-tight text-foreground";
