import { MAX_LENGTH, postAuthor, postTitle, articleText } from "@sb/shared";
import { parseHTML } from "linkedom";
import { z } from "zod";
import { TemporaryError } from "./errors";
import type { FetchPage } from "./fetch-page";
import type { PageContent } from "./read-page";

// X shows its pages only to browsers that run scripts, but gives the text of public posts
// to sites that embed them. https://docs.x.com/x-for-websites/oembed-api
const EMBED_API = "https://publish.x.com/oembed";

const embedSchema = z.object({
  html: z.string(),
  author_name: z.string().optional(),
  author_url: z.string().optional(),
});

/** Reads a public post. Long ones are cut, and quoted posts and images are missing. */
export async function readPost(
  url: string,
  fetchPage: FetchPage,
): Promise<PageContent> {
  const query = new URLSearchParams({ url, omit_script: "true", dnt: "true" });
  const { body } = await fetchPage(`${EMBED_API}?${query}`, "json");
  const embed = parseEmbed(body);

  const handle = /\/(\w{1,15})\/?$/.exec(embed.author_url ?? "")?.[1];
  const author = postAuthor(clean(embed.author_name ?? ""), handle);

  const { document } = parseHTML(`<html><body>${embed.html}</body></html>`);
  const paragraph = document.querySelector("blockquote p");
  const text = clean(paragraph ? articleText(paragraph) : "")
    // Shortened links and pictures: they say nothing about where they lead.
    .replace(/\s*(https?:\/\/t\.co\/\w+|pic\.(twitter|x)\.com\/\w+)/g, "")
    .trim();
  const title = postTitle(author, text);
  return {
    title,
    author,
    site: null,
    // A post with only a picture can still be found by who posted it.
    text: text || title,
    declaredUrl: null,
  };
}

function parseEmbed(body: string) {
  try {
    return embedSchema.parse(JSON.parse(body));
  } catch (error) {
    throw new TemporaryError("X gave an answer we can't read.", {
      cause: error,
    });
  }
}

/** Drops what Postgres refuses to store. */
function clean(text: string): string {
  return text
    .replaceAll("\0", "")
    .slice(0, MAX_LENGTH.capturedText)
    .toWellFormed()
    .trim();
}
