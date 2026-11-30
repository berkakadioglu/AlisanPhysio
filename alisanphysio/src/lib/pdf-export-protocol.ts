/**
 * The contract between the "Save as PDF" controls and the export routes. Pure
 * (no Node, no React, no DOM access at import time) so both sides share it.
 *
 * Saved programmes / saved days start by NAVIGATING to the GET route inside
 * the user's tap (no fetch, no blob). How that navigation asks for the PDF
 * depends on the device (exportAction below):
 *  - desktop: `download=1`, an attachment the browser saves under the server's
 *    file name;
 *  - iPad / iPhone (any browser, and the in-app browsers of WhatsApp, Gmail and
 *    Google's apps, which drop attachments and refuse new windows without a
 *    word): no download=1, so THIS tab shows the PDF inline, where the viewer's
 *    Share saves it or sends it on, and Back returns to the page.
 * A navigation can't report back, so the control adds a random token and the
 * route answers with a short-lived cookie named after it: "ok" with the PDF,
 * "fail" (with an empty 204, which leaves the page as it is) when it could not
 * be produced. A watchdog (src/lib/pdf-download.ts) offers a plain link when
 * neither arrives in EXPORT_WATCHDOG_MS.
 */

export type ExportResult = "ok" | "fail";
export type SavedExportMode = "program" | "template";

/** Tokens are client-generated: accept only short, URL- and cookie-safe ones. */
export const EXPORT_TOKEN_RE = /^[A-Za-z0-9_-]{8,64}$/;
/** Site-wide, so the button can read it on whichever page it sits. */
export const EXPORT_COOKIE_PATH = "/";
/** The cookie only has to outlive one render (the route caps renders at 60 s). */
export const EXPORT_COOKIE_MAX_AGE = 120;

export function isExportToken(value: unknown): value is string {
  return typeof value === "string" && EXPORT_TOKEN_RE.test(value);
}

export function exportCookieName(token: string): string {
  return `pdf-export-${token}`;
}

export type ExportVariant = "a4" | "phone";

/**
 * The GET route for a saved programme / saved day. `download`: the attachment
 * only desktop asks for. `token`: the result cookie's name (none for the plain
 * watchdog link). `variant` "phone": the phone PDF.
 */
export function exportRouteUrl(
  mode: SavedExportMode,
  id: string,
  { lang, token = null, variant = "a4", download = false }: {
    lang: string;
    token?: string | null;
    variant?: ExportVariant;
    download?: boolean;
  },
): string {
  const query = new URLSearchParams({ lang });
  if (download) query.set("download", "1");
  if (token) query.set("token", token);
  if (variant === "phone") query.set("variant", "phone");
  return `/admin/export/${mode}/${encodeURIComponent(id)}?${query}`;
}

/** Desktop: the attachment download (with the result cookie). */
export function savedExportUrl(
  mode: SavedExportMode,
  id: string,
  lang: string,
  token: string,
  variant: ExportVariant = "a4",
): string {
  return exportRouteUrl(mode, id, { lang, token, variant, download: true });
}

/** Apple touch devices: the PDF inline in this tab (the token still reports a failure). */
export function inlineExportUrl(
  mode: SavedExportMode,
  id: string,
  lang: string,
  token: string,
  variant: ExportVariant = "a4",
): string {
  return exportRouteUrl(mode, id, { lang, token, variant });
}

/** The watchdog's plain link: the PDF inline, no token. */
export function fallbackExportUrl(
  mode: SavedExportMode,
  id: string,
  lang: string,
  variant: ExportVariant = "a4",
): string {
  return exportRouteUrl(mode, id, { lang, variant });
}

/** A saved export with no result after this long shows "Didn't open? Open the PDF". */
export const EXPORT_WATCHDOG_MS = 25_000;
/** Polling for a late result stops here (the route caps a render at 60 s). */
export const EXPORT_GIVE_UP_MS = 90_000;

export type ExportDevice = "apple-touch" | "other";
/** saved: the record is what the editor shows; unsaved: edits on top of a saved record; never-saved: no record yet. */
export type ExportRecordState = "saved" | "unsaved" | "never-saved";
/** program / template: the "Save as PDF" button; share: the share dialog's phone and A4 rows (always the saved programme). */
export type ExportSurface = "program" | "template" | "share";
/**
 * download: GET with download=1 + token (desktop).
 * snapshot: POST the editor's own state, then download the blob (desktop).
 * open-inline: GET without download=1, token kept, in THIS tab (Apple touch).
 * save-and-open: the editor's own save, then open-inline (Apple touch).
 * save-first: nothing to open yet; the choices are disabled.
 */
export type ExportAction = "download" | "snapshot" | "open-inline" | "save-and-open" | "save-first";

/**
 * What a PDF tap does. On an Apple touch device nothing downloads, nothing
 * opens a window and nothing becomes a blob: in-app browsers drop all three
 * silently, and leaving unsaved edits for the viewer could lose them (an
 * in-app browser may reload the page on Back).
 */
export function exportAction(
  device: ExportDevice,
  state: ExportRecordState,
  surface: ExportSurface,
): ExportAction {
  if (device === "apple-touch") {
    return state === "saved" ? "open-inline" : state === "unsaved" ? "save-and-open" : "save-first";
  }
  if (state === "never-saved") return surface === "share" ? "save-first" : "snapshot";
  // The share dialog has only the saved programme to offer (its note says so).
  return state === "saved" || surface === "share" ? "download" : "snapshot";
}

export function exportDevice(nav: { maxTouchPoints?: number; platform?: string } | undefined): ExportDevice {
  return isAppleTouchDevice(nav) ? "apple-touch" : "other";
}

/** The result the route left for `token` in a `document.cookie` string. */
export function readExportResult(cookies: string, token: string): ExportResult | null {
  const name = `${exportCookieName(token)}=`;
  for (const part of cookies.split(";")) {
    const pair = part.trim();
    if (!pair.startsWith(name)) continue;
    const value = pair.slice(name.length);
    return value === "ok" || value === "fail" ? value : null;
  }
  return null;
}

/** The filename from a Content-Disposition header (RFC 5987 form first). */
export function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const extended = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header)?.[1];
  if (extended) {
    try {
      return decodeURIComponent(extended.trim());
    } catch {
      // fall through to the plain parameter
    }
  }
  return /filename\s*=\s*"([^"]+)"/i.exec(header)?.[1] ?? /filename\s*=\s*([^;\s]+)/i.exec(header)?.[1] ?? null;
}

/**
 * iOS / iPadOS WebKit (Safari, Chrome / Edge / Firefox on iPad and iPhone,
 * and the in-app browsers of WhatsApp, Gmail and Google's apps, which all use
 * it). iPadOS Safari presents itself as a Mac, so the rule is the one
 * Apple's own guidance implies: an Apple platform with more than one touch
 * point. No user-agent string parsing.
 */
export function isAppleTouchDevice(
  nav: { maxTouchPoints?: number; platform?: string } | undefined,
): boolean {
  if (!nav) return false;
  return (nav.maxTouchPoints ?? 0) > 1 && /^(Mac|iPad|iPhone|iPod)/.test(nav.platform ?? "");
}
