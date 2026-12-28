import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "./lib/safe-next";
import { sessionCookieOptions, supabaseEnv } from "./lib/supabase-env";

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
  if (!signedIn && pathname === "/" && search === "") {
    // Visitors get the landing page. The address stays `/`, where members have their saves.
    return withSession(
      NextResponse.rewrite(new URL("/welcome", request.url), { request }),
    );
  }
  if (!signedIn && pathname !== "/login" && pathname !== "/welcome") {
    const next = pathname + search;
    return redirect(`/login?next=${encodeURIComponent(next)}`);
  }
  if (signedIn && pathname === "/login") {
    return redirect(safeNext(searchParams.get("next")));
  }
  return response;

  function redirect(path: string) {
    return withSession(NextResponse.redirect(new URL(path, request.url)));
  }

  /** Copies the session cookies and cache headers set above to another response. */
  function withSession(other: NextResponse) {
    for (const cookie of response.cookies.getAll()) {
      other.cookies.set(cookie);
    }
    for (const name of ["cache-control", "expires", "pragma"]) {
      const value = response.headers.get(name);
      if (value) other.headers.set(name, value);
    }
    return other;
  }
}

export const config = {
  // Everything except static files.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
