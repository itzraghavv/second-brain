import "server-only";
import type { Database } from "@sb/shared";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { sessionCookieOptions, supabaseEnv } from "@/lib/supabase-env";

export type Db = SupabaseClient<Database>;

/** Acts as the signed-in user, so row-level security applies. Create one per request. */
export async function createSessionClient(): Promise<Db> {
  const cookieStore = await cookies();
  // The client reads the clock to check the session's expiry, which Next.js reports as an
  // error while it prerenders a page ahead of time. This makes it wait for a real request.
  await io();
  const { url, publishableKey } = supabaseEnv();

  return createServerClient<Database>(url, publishableKey, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Pages can't set cookies. src/proxy.ts has already saved a refreshed session.
        }
      },
    },
  });
}

/** Skips row-level security. Every query made with it must filter by `user_id` itself. */
export function createSecretClient(): Db {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) {
    throw new Error(
      "SUPABASE_SECRET_KEY isn't set. Add it to apps/web/.env.local.",
    );
  }
  return createClient<Database>(supabaseEnv().url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
