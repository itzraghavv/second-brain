import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";
import { sessionCookieOptions, supabaseEnv } from "@/lib/supabase-env";

/**
 * Keeps the session fresh and sends visitors to the right place. This is a convenience,
 * not the access check: pages and API routes check the user themselves.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, publishableKey } = supabaseEnv();

  const supabase = createServerClient(url, publishableKey, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        // Pass the new session on to the page as well as back to the browser.
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        // These stop a CDN from caching one person's session for another.
        for (const [name, value] of Object.entries(headers)) {
          response.headers.set(name, value);
        }
      },
    },
  });

  // Refreshes an expired session. Nothing may run between creating the client and this.
  const { data } = await supabase.auth.getClaims();
  const signedIn = data !== null;

  const { pathname, search, searchParams } = request.nextUrl;
  if (pathname.startsWith("/api/") || pathname.startsWith("/auth/")) {
    return response;
  }
  if (!signedIn && pathname !== "/login") {
    const next = pathname + search;
    const query = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
    return redirectWithSession(`/login${query}`);
  }
  if (signedIn && pathname === "/login") {
    return redirectWithSession(safeNext(searchParams.get("next")));
  }
  return response;

  /** A redirect that keeps the session cookies and cache headers set above. */
  function redirectWithSession(path: string) {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    for (const cookie of response.cookies.getAll()) {
      redirect.cookies.set(cookie);
    }
    for (const name of ["cache-control", "expires", "pragma"]) {
      const value = response.headers.get(name);
      if (value) redirect.headers.set(name, value);
    }
    return redirect;
  }
}

export const config = {
  // Everything except static files.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
