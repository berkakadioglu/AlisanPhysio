/**
 * How the session's cookies are written, by the server only. Safari deletes a
 * cookie that a script wrote after seven days; one from the server stays as
 * long as it says. No script reads the session either, so none can take it.
 */
export const SESSION_COOKIE_OPTIONS = {
  path: "/",
  sameSite: "lax",
  httpOnly: true,
  // The site is https only; a local http server has to keep working.
  secure: Boolean(process.env.VERCEL),
  // 400 days, the longest a browser accepts; written again with every refresh.
  maxAge: 400 * 24 * 60 * 60,
} as const;
