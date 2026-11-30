/**
 * Browser-side delivery for the "Save as PDF" controls. Nothing here runs at
 * import time; every function touches the DOM only when called.
 *
 * Why it looks like this:
 *  1. iOS / iPadOS WebKit only honours a download or a new window started
 *     INSIDE the user's tap, and the in-app browsers of WhatsApp, Gmail and
 *     Google's apps drop attachments and refuse new windows altogether, with
 *     no error. So saved exports NAVIGATE (src/lib/pdf-export-protocol.ts
 *     decides how), and Apple touch devices never get a blob or a window.
 *  2. A navigation can't report back: createExportWatch reads the route's
 *     result cookie, and after EXPORT_WATCHDOG_MS without one it stops the
 *     spinner and offers a plain link instead.
 *  3. An object URL (the desktop snapshot download) is read asynchronously,
 *     after the click returns, so it is only revoked after REVOKE_AFTER_MS or
 *     when the page goes away.
 */
import {
  EXPORT_COOKIE_PATH,
  EXPORT_GIVE_UP_MS,
  EXPORT_WATCHDOG_MS,
  exportCookieName,
  readExportResult,
} from "@/lib/pdf-export-protocol";

/** Long enough for any browser to have read the blob. */
export const REVOKE_AFTER_MS = 60_000;

const liveUrls = new Set<string>();
let pagehideBound = false;

function revokeNow(url: string): void {
  if (liveUrls.delete(url)) URL.revokeObjectURL(url);
}

/** Revoke an object URL later — never in the tick that handed it out. */
export function revokeLater(url: string, ms: number = REVOKE_AFTER_MS): void {
  liveUrls.add(url);
  setTimeout(() => revokeNow(url), ms);
  if (!pagehideBound) {
    pagehideBound = true;
    window.addEventListener("pagehide", () => {
      for (const u of [...liveUrls]) revokeNow(u);
    });
  }
}

/** Desktop download of a ready blob (the server's filename, no navigation). */
export function downloadBlob(blob: Blob, filename: string): void {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  revokeLater(href);
}

/** A random token for one saved-export navigation (URL- and cookie-safe). */
export function newExportToken(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Where a saved export stands, for the control that started it (`key`). */
export type ExportWatchState =
  | { phase: "idle" }
  | { phase: "waiting"; key: string }
  | { phase: "stalled"; key: string; fallback: ExportFallback };

/** The watchdog's plain link: the inline PDF, no token. */
export interface ExportFallback {
  href: string;
  /** Desktop: a new tab. Apple touch devices: this tab (in-app browsers refuse new ones). */
  newTab: boolean;
}

export interface ExportStart {
  key: string;
  token: string;
  /** The navigation (savedExportUrl or inlineExportUrl). */
  url: string;
  fallback: ExportFallback;
}

/** The browser bits the watch needs (injected, so Node tests run it on fake timers). */
export interface ExportWatchEnv {
  readCookies(): string;
  writeCookie(value: string): void;
  navigate(url: string): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
  now(): number;
  /** pageshow; the callback gets `event.persisted`. Returns the unsubscribe. */
  onPageShow(fn: (persisted: boolean) => void): () => void;
}

export function browserExportEnv(): ExportWatchEnv {
  return {
    readCookies: () => document.cookie,
    writeCookie: (value) => {
      document.cookie = value;
    },
    navigate: (url) => window.location.assign(url),
    setInterval: (fn, ms) => window.setInterval(fn, ms),
    clearInterval: (id) => window.clearInterval(id as number),
    now: () => Date.now(),
    onPageShow: (fn) => {
      const handler = (e: PageTransitionEvent) => fn(e.persisted);
      window.addEventListener("pageshow", handler);
      return () => window.removeEventListener("pageshow", handler);
    },
  };
}

/**
 * One control's saved exports. start() navigates (inside the tap) and polls
 * the result cookie: "ok" ends the wait quietly, "fail" calls onFail (the red
 * toast). With no result after `watchdogMs` while the page is still here, the
 * state becomes "stalled" and carries the plain link; polling goes on until
 * `giveUpMs` so a late failure still reports. Coming back from the
 * back-forward cache (pageshow with persisted) clears everything: a page
 * restored from the PDF viewer never shows a spinner.
 */
export function createExportWatch(
  env: ExportWatchEnv,
  {
    onChange,
    onFail,
    watchdogMs = EXPORT_WATCHDOG_MS,
    giveUpMs = EXPORT_GIVE_UP_MS,
    intervalMs = 250,
  }: {
    onChange: (state: ExportWatchState) => void;
    onFail: () => void;
    watchdogMs?: number;
    giveUpMs?: number;
    intervalMs?: number;
  },
) {
  let state: ExportWatchState = { phase: "idle" };
  let timer: unknown = null;
  let token: string | null = null;

  function set(next: ExportWatchState) {
    state = next;
    onChange(next);
  }

  function stopPolling() {
    if (timer !== null) env.clearInterval(timer);
    timer = null;
    if (token) env.writeCookie(`${exportCookieName(token)}=; Max-Age=0; Path=${EXPORT_COOKIE_PATH}`);
    token = null;
  }

  function start({ key, token: next, url, fallback }: ExportStart) {
    stopPolling();
    token = next;
    const started = env.now();
    set({ phase: "waiting", key });
    timer = env.setInterval(() => {
      const result = readExportResult(env.readCookies(), next);
      if (result) {
        stopPolling();
        set({ phase: "idle" });
        if (result === "fail") onFail();
        return;
      }
      const elapsed = env.now() - started;
      if (elapsed >= watchdogMs && state.phase === "waiting") set({ phase: "stalled", key, fallback });
      if (elapsed >= giveUpMs) stopPolling();
    }, intervalMs);
    env.navigate(url);
  }

  /** The link was used, or the control was closed: back to idle. */
  function dismiss() {
    stopPolling();
    if (state.phase !== "idle") set({ phase: "idle" });
  }

  const unsubscribe = env.onPageShow((persisted) => {
    if (persisted) dismiss();
  });

  function dispose() {
    stopPolling();
    unsubscribe();
  }

  return { start, dismiss, dispose };
}

export type ExportWatch = ReturnType<typeof createExportWatch>;

/**
 * Is the staff session still valid? true / false, or null when the probe
 * itself failed (offline) — callers then carry on rather than block.
 */
export async function checkExportSession(): Promise<boolean | null> {
  try {
    const res = await fetch("/admin/export/session", { cache: "no-store", credentials: "same-origin" });
    return res.status === 204 && !res.redirected;
  } catch {
    return null;
  }
}
