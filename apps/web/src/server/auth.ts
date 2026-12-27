import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createSessionClient, type Db } from "./supabase";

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
  db: Db;
}

/** For API routes: the caller, or null. Extension tokens (PR 5) will be checked here too. */
export async function resolveAuth(): Promise<Auth | null> {
  const user = await getCurrentUser();
  return user && { userId: user.id, db: await createSessionClient() };
}

/** For pages: like `resolveAuth`, but sends visitors who aren't signed in to the login page. */
export async function requireAuth(): Promise<Auth> {
  return (await resolveAuth()) ?? redirect("/login");
}
