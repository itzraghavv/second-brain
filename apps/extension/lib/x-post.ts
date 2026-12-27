import { postAuthor, postTitle, xPostId } from "@sb/shared";
import type { Page } from "./page";
import {
  AUTHOR,
  IMAGE,
  NO_DESCRIPTION,
  POST,
  POST_LINK,
  TEXT,
} from "./x-selectors";

/** The post an element is in. */
export function postAround(target: EventTarget | null): Element | null {
  return target instanceof Element ? target.closest(POST) : null;
}

/** On the page of a single post: that post, not the replies or what it replies to. */
export function mainPost(page: Document): Element | null {
  const id = xPostId(page.location.href);
  if (!id) return null;
  return (
    [...page.querySelectorAll(POST)].find(
      (post) => xPostId(postUrl(post) ?? "") === id,
    ) ?? null
  );
}

/** Reads a post. Null if its address can't be found, because then it can't be saved. */
export function readPostElement(post: Element): Page | null {
  const url = postUrl(post);
  if (!url) return null;

  const authors: (string | null)[] = [];
  const parts: string[] = [];
  let ownText = "";
  // In the order of the page: author, text and images, then the same of a quoted post.
  for (const element of post.querySelectorAll(`${AUTHOR}, ${TEXT}, ${IMAGE}`)) {
    if (element.matches(AUTHOR)) {
      const author = readAuthor(element);
      if (authors.push(author) > 1) {
        parts.push(`Quoting ${author ?? "another post"}:`);
      }
    } else if (element.matches(TEXT)) {
      const text = textOf(element).trim();
      if (text) parts.push(text);
      if (authors.length <= 1) ownText ||= text;
    } else {
      const alt = element.getAttribute("alt")?.trim();
      if (alt && alt !== NO_DESCRIPTION) parts.push(`Image: ${alt}`);
    }
  }

  const handle = new URL(url).pathname.split("/")[1];
  const author = authors[0] ?? postAuthor(null, handle === "i" ? null : handle);
  return {
    url,
    title: postTitle(author, ownText),
    author: author ?? undefined,
    text: parts.join("\n\n"),
    selection: selectionIn(post),
  };
}

/** The post's own address, without what follows the ID, such as "/photo/1". */
function postUrl(post: Element): string | null {
  const links = [...post.querySelectorAll<HTMLAnchorElement>(POST_LINK)];
  const addresses = links.flatMap((link) => {
    const { pathname } = new URL(link.href);
    const path = /^\/\w+(\/web)?\/status\/\d+/.exec(pathname)?.[0];
    return path ? { url: `https://x.com${path}`, link } : [];
  });
  const own = addresses.find(({ link }) => link.querySelector("time"));
  if (own) return own.url;
  // Pictures of a quoted post link to that post. Rather none than the wrong one.
  const ids = new Set(addresses.map(({ url }) => xPostId(url)));
  return ids.size === 1 ? (addresses[0]?.url ?? null) : null;
}

/** "Ada Lovelace (@ada)", from a text such as "Ada Lovelace@ada·2h". */
function readAuthor(element: Element): string | null {
  const text = textOf(element).replace(/\s+/g, " ");
  const match = /^(.*?)\s*@(\w{1,15})\s*(?:·|$)/.exec(text);
  return match ? postAuthor(match[1]?.trim(), match[2]) : null;
}

/** The text as shown: X uses images for emoji. */
function textOf(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (node instanceof HTMLImageElement) return node.alt;
  if (node instanceof HTMLBRElement) return "\n";
  return [...node.childNodes].map(textOf).join("");
}

/** The selected text, if it is in this post. */
function selectionIn(post: Element): string {
  const selection = post.ownerDocument.getSelection();
  return selection?.anchorNode && post.contains(selection.anchorNode)
    ? selection.toString()
    : "";
}
