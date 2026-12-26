// Posts on X. The extension reads them in the browser, and the worker from X's public embed.

const HOSTS = new Set(["x.com", "twitter.com"]);
const MAX_TITLE_TEXT = 100;

/** The ID of the post an address belongs to, or null for profiles and other sites. */
export function xPostId(address: string): string | null {
  if (!isX(address)) return null;
  return /\/status(?:es)?\/(\d+)/.exec(new URL(address).pathname)?.[1] ?? null;
}

export function isX(address: string | undefined): address is string {
  if (!address || !URL.canParse(address)) return false;
  const { hostname, protocol } = new URL(address);
  return (
    /^https?:$/.test(protocol) &&
    HOSTS.has(hostname.replace(/^www\./, "").replace(/^(m|mobile)\./, ""))
  );
}

/** "Ada Lovelace (@ada)", or as much of it as is known. */
export function postAuthor(
  name: string | null | undefined,
  handle: string | null | undefined,
): string | null {
  if (!handle) return name || null;
  return name ? `${name} (@${handle})` : `@${handle}`;
}

/** Posts have no title, so this makes one from the author and the first words. */
export function postTitle(author: string | null, text: string): string {
  let start = text.replace(/\s+/g, " ").trim();
  if (start.length > MAX_TITLE_TEXT) {
    const cut = start.slice(0, MAX_TITLE_TEXT);
    // At a space if there is one near the end: not every language has them.
    const space = cut.lastIndexOf(" ");
    start = `${(space > MAX_TITLE_TEXT / 2 ? cut.slice(0, space) : cut).toWellFormed()}…`;
  }
  if (!start) return `Post by ${author ?? "someone"} on X`;
  return author ? `${author}: ${start}` : start;
}
