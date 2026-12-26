/** Why a sign-in failed. Goes in the login page's URL, so it is a code, not text. */
export type AuthErrorCode =
  "not_allowed" | "link_expired" | "other_browser" | "rate_limited" | "failed";

const MESSAGES: Record<AuthErrorCode, string> = {
  not_allowed: "This email isn't on the allow list, so it can't sign up.",
  link_expired:
    "That link has expired or was already used. Ask for a new one below.",
  other_browser:
    "Open the link in the browser you asked for it from, or ask for a new one below.",
  rate_limited: "Too many sign-in emails. Wait a while, or use GitHub.",
  failed: "Sign-in didn't work. Try again.",
};

/** The text for a code from the URL. Unknown codes get the general message. */
export function authErrorMessage(code: string): string {
  return Object.hasOwn(MESSAGES, code)
    ? MESSAGES[code as AuthErrorCode]
    : MESSAGES.failed;
}

/** Works out what went wrong from a Supabase Auth error or its redirect parameters. */
export function toAuthErrorCode(error: {
  code?: string | null;
  message?: string | null;
}): AuthErrorCode {
  // The message comes from require_allowed_email in the signup_allow_list migration.
  // Supabase passes it on without a code of its own.
  if (error.message?.includes("not on the allow list")) return "not_allowed";

  switch (error.code) {
    case "otp_expired":
    case "flow_state_expired":
    case "flow_state_not_found":
      return "link_expired";
    case "pkce_code_verifier_not_found":
    case "bad_code_verifier":
      return "other_browser";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "rate_limited";
    default:
      return "failed";
  }
}
