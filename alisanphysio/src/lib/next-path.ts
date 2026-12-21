/**
 * The page someone asked for before signing in (`/login?next=...`). It comes
 * from the address bar, so only a plain path on this site passes; everything
 * else is dropped and the usual start page opens.
 */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500) return null;
  // "//host" and "/\host" are other sites to a browser; control characters are dropped by it.
  if (!/^\/(?![/\\])/.test(value) || /[\\\u0000-\u0020\u007f]/.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value, "https://next.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "https://next.invalid") return null;
  const path = url.pathname + url.search;
  // Dots and escapes are settled now: look again.
  if (!/^\/(?![/\\])/.test(path) || /^\/login(?:[/?]|$)/.test(path)) return null;
  return path;
}

/**
 * `/login`, remembering a page inside the client's or the staff's area. The
 * start pages open anyway, and an address that does not exist is not worth
 * coming back to.
 */
export function loginPath(pathname: string, search = ""): string {
  const next = safeNextPath(pathname + search);
  return next && /^\/(?:dashboard|admin)\/./.test(next) ? `/login?next=${encodeURIComponent(next)}` : "/login";
}
