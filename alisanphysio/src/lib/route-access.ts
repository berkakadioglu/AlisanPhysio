import { isClientAddressPath } from "@/lib/client-address";

export type AccessRole = "admin" | "manager" | "client" | null;

export type RouteAccessInput = {
  pathname: string;
  authenticated: boolean;
  role: AccessRole;
  publicPaths: readonly string[];
};

/**
 * The old blocked screen. Membership no longer gates anything, so the page is
 * gone; old links and bookmarks still land somewhere sensible.
 */
export const LEGACY_MEMBERSHIP_INACTIVE_PATH = "/membership-inactive";

export function portalPathForRole(
  role: unknown,
  authenticated: boolean,
): "/login" | "/dashboard" | "/admin" {
  if (!authenticated) return "/login";
  return role === "admin" || role === "manager" ? "/admin" : "/dashboard";
}

export function isPublicPath(
  pathname: string,
  publicPaths: readonly string[],
): boolean {
  return publicPaths.some(
    (path) => pathname === path || (path !== "/" && pathname.startsWith(`${path}/`)),
  );
}

/**
 * Pure redirect decision used by the live proxy and by decision-trace tests.
 * Returning null means the request continues unchanged.
 *
 * Only two gates: sign-in for non-public routes, and staff-only /admin.
 * Membership is never checked: every signed-in client reaches the dashboard.
 */
export function routeRedirect({
  pathname,
  authenticated,
  role,
  publicPaths,
}: RouteAccessInput): string | null {
  if (pathname === LEGACY_MEMBERSHIP_INACTIVE_PATH) {
    return authenticated && role === "client" ? "/dashboard" : "/";
  }

  // A client's own address asks for the password itself, on its own page.
  const isPublic = isPublicPath(pathname, publicPaths) || isClientAddressPath(pathname);

  if (!authenticated) {
    return isPublic ? null : "/login";
  }

  const isStaff = role === "admin" || role === "manager";

  if (pathname === "/login") {
    return portalPathForRole(role, true);
  }

  if (pathname.startsWith("/admin") && !isStaff) {
    return "/dashboard";
  }

  return null;
}
