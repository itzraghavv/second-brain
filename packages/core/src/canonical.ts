import type { SourceType } from "@sb/shared";

/** Parameters that say where a visitor came from, not which page it is. */
const TRACKING_PARAMS = new Set(["fbclid", "gclid", "ref", "si"]);

const VIDEO_ID = /^[\w-]{11}$/;

/** The URL if it is a web address, otherwise null. */
export function parseWebUrl(input: string): URL | null {
  if (!URL.canParse(input)) return null;
  const url = new URL(input);
  return url.protocol === "http:" || url.protocol === "https:" ? url : null;
}

/**
 * One form for every address of the same page, so a second save finds the first one.
 * It identifies a page. To open or fetch the page, use the address the user saved.
 * Returns null for anything that isn't a web address.
 */
export function canonicalizeUrl(input: string): string | null {
  const url = parseWebUrl(input);
  if (!url) return null;

  const videoId = youTubeVideoId(url);
  if (videoId) return `https://youtube.com/watch?v=${videoId}`;

  const postId = xPostId(url);
  if (postId) return `https://x.com/i/status/${postId}`;

  // The same page over http and https is one page.
  url.protocol = "https:";
  url.hostname = bareHost(url);
  url.username = "";
  url.password = "";
  // "#section" is a place on the page, but "#/inbox" and "#!/inbox" are pages of their own.
  if (!/^#!?\//.test(url.hash)) url.hash = "";

  for (const name of [...url.searchParams.keys()]) {
    const lower = name.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
      url.searchParams.delete(name);
    }
  }
  url.searchParams.sort();

  url.pathname = url.pathname.replace(/\/+$/, "");
  return url.toString();
}

/** What kind of save an address is. */
export function detectSource(input: string): SourceType {
  const url = parseWebUrl(input);
  if (url && youTubeVideoId(url)) return "youtube";
  if (url && xPostId(url)) return "x";
  return "web";
}

function bareHost(url: URL): string {
  return url.hostname.replace(/^www\./, "");
}

/** The video's ID, or null for channels, playlists and other sites. */
export function youTubeVideoId(url: URL): string | null {
  const host = bareHost(url).replace(/^(m|music)\./, "");
  const [first, second] = url.pathname.split("/").filter(Boolean);

  let id: string | null | undefined;
  if (host === "youtu.be") {
    id = first;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (first === "watch") id = url.searchParams.get("v");
    else if (["shorts", "embed", "live"].includes(first ?? "")) id = second;
  }
  return id && VIDEO_ID.test(id) ? id : null;
}

/** The post's ID, or null for profiles and other sites. */
function xPostId(url: URL): string | null {
  const host = bareHost(url).replace(/^(m|mobile)\./, "");
  if (host !== "x.com" && host !== "twitter.com") return null;
  return /\/status(?:es)?\/(\d+)/.exec(url.pathname)?.[1] ?? null;
}
