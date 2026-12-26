/** Read when a request needs it, so the app still builds without a database. */
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error(
      "Supabase isn't set up. Fill in apps/web/.env.local; the README's Database section has the steps.",
    );
  }
  return { url, publishableKey };
}

/** Only server code uses the session, so scripts in the page can't read it. */
export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
};
