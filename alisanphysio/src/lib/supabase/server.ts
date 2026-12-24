import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase/session-cookies";

/**
 * Supabase client for use in Server Components, Route Handlers and Server Actions.
 *
 * NOTE (Next.js 16): `cookies()` is async-only, so this factory is async and
 * must be awaited: `const supabase = await createClient()`. While a page is made
 * everybody gets the same one, so a layout and its page can share what they read.
 */
export const createClient = cache(async () => {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: SESSION_COOKIE_OPTIONS,
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have a proxy (middleware) refreshing
            // user sessions — which this app does (see proxy.ts).
          }
        },
      },
    },
  );
});
