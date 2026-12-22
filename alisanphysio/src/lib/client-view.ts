/** The client's route family; the staff "view as client" routes mirror it. */
export const DASHBOARD_BASE = "/dashboard";

/** Root of the staff read-only "view as client" routes for one client. */
export function clientViewBase(clientId: string): string {
  return `/admin/clients/${clientId}/view`;
}

export type ClientTabId = "program" | "progress" | "nutrition";

/**
 * The tab a path belongs to, under the client's own root or the staff
 * preview's. The home and every month's page are "program"; the monthly review
 * and anything outside the root have no tab.
 */
export function activeTabFor(pathname: string, base = DASHBOARD_BASE): ClientTabId | null {
  if (pathname === base) return "program";
  if (!pathname.startsWith(`${base}/`)) return null;
  const [page, ...rest] = pathname.slice(base.length + 1).split("/");
  if (page === "progress" || page === "nutrition") return page;
  if (page === "review" || rest.length > 0) return null;
  return "program";
}
