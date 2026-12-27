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
 * page, the blog's front page or a login form isn't the same page as every other one that
 * does. Two saves of one page are a smaller problem than losing one of two pages.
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
    if (address === saved) return address;
    if (!identifiesPage(address)) continue;
    // Without a redirect, the page itself says that this is its address.
    if (final === saved || staysOnPage(saved, address)) return address;
  }
  return saved;
}

function identifiesPage(address: string): boolean {
  const { hostname, pathname, search } = new URL(address);
  if (address.length > MAX_URL_LENGTH) return false;
  if (pathname === "/" && !search) return false;
  return !SHARED_PATH.test(pathname) && !SHARED_HOST.test(hostname);
}

/** Whether a redirect probably led to the same page, and not to a list of pages. */
function staysOnPage(saved: string, address: string): boolean {
  const [from, to] = [new URL(saved), new URL(address)];
  const [before, after] = [pathParts(from), pathParts(to)];
  // If the query is gone, it may have been what said which page this is.
  const keepsQuery = to.search !== "" || from.search === "";
  if (after.length > 0 && keepsQuery && before.join("/") === after.join("/")) {
    return true;
  }

  const last = after.at(-1);
  // "blog", "news.html" or "Archive" name a section. An article has several words or a number.
  if (!last || !/[\d_-]/.test(last)) {
    return from.host !== to.host
      ? after.length > 1 || /\d/.test(to.search)
      : after.length > before.length;
  }
  if (from.host !== to.host) return true;
  if (after.length < before.length) return last === before.at(-1);
  if (after.length > 1) return true;
  // Such as "/all-posts". A page that only moved has some of its words left.
  const words = new Set(wordsOf(before.join("-")));
  return wordsOf(last).some((word) => words.has(word));
}

/** The parts of the path, without a language such as "en" or "pt-br" at the start. */
function pathParts({ pathname }: URL): string[] {
  const parts = pathname.toLowerCase().split("/").filter(Boolean);
  return /^[a-z]{2}(-[a-z]{2})?$/.test(parts[0] ?? "") ? parts.slice(1) : parts;
}

function wordsOf(text: string): string[] {
  return text.split(/[^a-z0-9%]+/).filter((word) => word.length > 2);
}
