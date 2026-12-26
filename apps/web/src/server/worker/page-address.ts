import { canonicalizeUrl } from "@sb/core";
import { MAX_URL_LENGTH } from "@sb/shared";

/** Where many different pages of a site can end up. */
const SHARED_PATH =
  /\/(log-?in|sign-?in|sign_in|auth|sso|consent|captcha|error|404|not-?found)(\/|\.|$)/i;
const SHARED_HOST = /^(accounts?|login|auth|sso|consent)\./i;

/**
 * The canonical address of a page after fetching it: what the page declares, or where the
 * redirects ended. Two saves with the same one are merged, so anything that doubtfully
 * identifies the page keeps the saved address: a dead article that redirects to the home
 * page or a login form isn't the same page as every other one that does.
 */
export function pageAddress(
  savedUrl: string,
  finalUrl: string,
  declaredUrl: string | null,
): string | null {
  const saved = canonicalizeUrl(savedUrl);
  const final = canonicalizeUrl(finalUrl);
  if (!saved || !final) return saved;

  const declared = declaredUrl && canonicalizeUrl(declaredUrl);
  // Another site may not decide which page this is.
  const trusted =
    declared && new URL(declared).host === new URL(final).host
      ? declared
      : null;

  for (const address of [trusted, final]) {
    if (!address) continue;
    if (address === saved || identifiesPage(address)) return address;
  }
  return saved;
}

function identifiesPage(address: string): boolean {
  const { hostname, pathname, search } = new URL(address);
  if (address.length > MAX_URL_LENGTH) return false;
  if (pathname === "/" && !search) return false;
  return !SHARED_PATH.test(pathname) && !SHARED_HOST.test(hostname);
}
