import "server-only";
import { createHash } from "node:crypto";
import { accessTokenSchema } from "@sb/shared";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createSecretClient, createSessionClient, type Db } from "./supabase";

export interface CurrentUser {
  id: string;
  email: string;
}

/** The signed-in user, or null. The token's signature is checked, not just the cookie. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createSessionClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return null;
  return { id: data.claims.sub, email: data.claims.email ?? "" };
});

/** For pages: the signed-in user, or a redirect to the login page. */
export async function requireUser(): Promise<CurrentUser> {
  return (await getCurrentUser()) ?? redirect("/login");
}

/** Who is asking, and a database client to serve them with. */
export interface Auth {
  userId: string;
  /** With a token, this skips row-level security, so queries must filter by `userId`. */
  db: Db;
  via: "session" | "token";
}

/** For API routes: the caller, or null. */
export async function resolveAuth(request: Request): Promise<Auth | null> {
  // A request with a token is judged by that alone, even if it also has a session cookie.
  const bearer = /^Bearer +(.*)$/i.exec(
    request.headers.get("authorization") ?? "",
  );
  return bearer ? resolveToken(bearer[1] ?? "") : resolveSession();
}

/** For pages: the signed-in user's session, or a redirect to the login page. */
export async function requireAuth(): Promise<Auth> {
  return (await resolveSession()) ?? redirect("/login");
}

/** Tokens are stored as this. They are random and long, so a slow hash isn't needed. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function resolveSession(): Promise<Auth | null> {
  const user = await getCurrentUser();
  return (
    user && {
      userId: user.id,
      db: await createSessionClient(),
      via: "session",
    }
  );
}

async function resolveToken(token: string): Promise<Auth | null> {
  if (!accessTokenSchema.safeParse(token).success) return null;

  const db = createSecretClient();
  // Finds the token and notes that it was used, in one round trip.
  const { data, error } = await db
    .from("api_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("token_hash", hashToken(token))
    .is("revoked_at", null)
    .select("user_id")
    .maybeSingle();
  if (error) throw error;
  return data && { userId: data.user_id, db, via: "token" };
}
