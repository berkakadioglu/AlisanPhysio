import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { PUBLIC_PATHS } from "@/lib/constants";
import { routeRedirect } from "@/lib/route-access";
import { DEMO_REQUEST_HEADER } from "@/lib/demo-route";
import { loginPath } from "@/lib/next-path";
import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase/session-cookies";

/**
 * Refreshes the Supabase auth session on every matched request and guards
 * protected routes. Called from the root `proxy.ts` (Next.js 16 renamed the
 * `middleware` convention to `proxy`).
 *
 * Route gates: sign-in for non-public routes, and the admin area (/admin) for
 * staff roles only (pages/actions also re-check). Membership is not a gate:
 * every signed-in client reaches the dashboard. The old /membership-inactive
 * URL redirects (see routeRedirect).
 *
 * This is the only place that renews a session: no script in the browser holds
 * one, and the renewed cookies go out with every kind of answer, redirects too.
 */
export async function updateSession(request: NextRequest) {
  const responseForApp = () => {
    const forwardedHeaders = new Headers(request.headers);
    forwardedHeaders.set(DEMO_REQUEST_HEADER, "0");
    return NextResponse.next({ request: { headers: forwardedHeaders } });
  };
  let supabaseResponse = responseForApp();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: SESSION_COOKIE_OPTIONS,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = responseForApp();
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT: Do not run code between createServerClient and getUser().
  // getUser() revalidates the token and refreshes cookies when needed.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone();
    const [target, query = ""] = path.split("?");
    url.pathname = target;
    url.search = query;
    const response = NextResponse.redirect(url);
    // A renewed session replaces the old one: losing it here would sign the
    // person out on their next visit.
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  };

  let role: string | null = null;
  if (user) {
    // One read of the caller's own row (RLS lets a user read their own profile).
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single<{ role: string | null }>();

    role = profile?.role ?? null;
  }

  const redirectPath = routeRedirect({
    pathname,
    authenticated: Boolean(user),
    role:
      role === "admin" || role === "manager" || role === "client" ? role : null,
    publicPaths: PUBLIC_PATHS,
  });

  if (redirectPath) {
    // Signed out on the way to a page: it opens after signing in.
    const wanted = redirectPath === "/login" && request.method === "GET" ? loginPath(pathname, search) : redirectPath;
    return redirectTo(wanted);
  }

  return supabaseResponse;
}
