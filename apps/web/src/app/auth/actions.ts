"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { authErrorMessage, toAuthErrorCode } from "@/lib/auth-errors";
import { safeNext } from "@/lib/safe-next";
import { createSessionClient } from "@/server/supabase";

export type MagicLinkState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; email: string; message: string };

export async function sendMagicLink(
  _previous: MagicLinkState,
  form: FormData,
): Promise<MagicLinkState> {
  const typed = String(form.get("email") ?? "").trim();
  const email = z.email().safeParse(typed);
  if (!email.success) {
    return {
      status: "error",
      email: typed,
      message: "Enter a full email address, such as you@example.com.",
    };
  }

  const supabase = await createSessionClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo: await callbackUrl(form.get("next")) },
  });
  if (error) {
    return {
      status: "error",
      email: typed,
      message: authErrorMessage(toAuthErrorCode(error)),
    };
  }
  return { status: "sent", email: email.data };
}

export async function signInWithGitHub(form: FormData) {
  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo: await callbackUrl(form.get("next")) },
  });
  if (error) redirect(`/login?error=${toAuthErrorCode(error)}`);
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createSessionClient();
  // Only this browser. Other devices stay signed in.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

/**
 * Uses the address the visitor is on, so previews and production need no setting.
 * Supabase only redirects to addresses on the project's own list.
 */
async function callbackUrl(next: unknown): Promise<string> {
  const requestHeaders = await headers();
  const origin =
    requestHeaders.get("origin") ?? `https://${requestHeaders.get("host")}`;
  const url = new URL("/auth/callback", origin);
  const path = safeNext(next);
  if (path !== "/") url.searchParams.set("next", path);
  return url.toString();
}
