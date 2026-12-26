/**
 * Where to go after signing in. Only paths inside this app are allowed; anything else,
 * such as "//evil.example", becomes the home page.
 */
export function safeNext(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/")) return "/";
  try {
    // Parsing catches what a prefix check misses, such as "/\evil.example".
    const base = "http://app.invalid";
    const url = new URL(next, base);
    // Resolving "/x/..//evil.example" leaves two leading slashes, which is another host.
    const isLocal = url.origin === base && !url.pathname.startsWith("//");
    return isLocal ? url.pathname + url.search : "/";
  } catch {
    return "/";
  }
}
