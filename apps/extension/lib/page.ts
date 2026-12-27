import { MAX_LENGTH, type SaveItemInput, xPostId } from "@sb/shared";
import type { Capture } from "./capture";
import { readPost } from "./x-tab";

export interface Page extends Capture {
  url: string;
}

type Tab = Pick<Browser.tabs.Tab, "id" | "url" | "title">;

/** Chrome's own pages, local files and empty tabs can't be saved. */
export function isSavable(url: string | undefined): url is string {
  return /^https?:\/\//i.test(url ?? "");
}

/** Reads a tab the user has just acted on. Null if it isn't a web page. */
export async function readPage(tab: Tab): Promise<Page | null> {
  const { id, url, title = "" } = tab;
  if (id === undefined || !isSavable(url)) return null;
  if (xPostId(url)) {
    // The rest of the page is other people's posts. Without the post's own text, the server
    // gets what it can from the address.
    const post = await readPost(id, "page");
    return typeof post === "object" && post
      ? post
      : { url, title, text: "", selection: "" };
  }
  try {
    const [frame] = await browser.scripting.executeScript({
      target: { tabId: id },
      files: ["/capture.js"],
    });
    const captured = frame?.result as Capture | undefined;
    if (captured) {
      return { ...captured, url, title: captured.title || title };
    }
  } catch {
    // Chrome keeps extensions out of a few sites, such as its Web Store.
  }
  return { url, title, text: "", selection: "" };
}

/** A page as the API takes it. Long texts are cut, since the API refuses them. */
export function toSaveInput(
  page: Page,
  typed: { note?: string; tags?: string[] } = {},
): SaveItemInput {
  return {
    url: page.url,
    title: page.title.trim().slice(0, MAX_LENGTH.title),
    author: page.author?.slice(0, MAX_LENGTH.author),
    capturedText: page.text.trim().slice(0, MAX_LENGTH.capturedText),
    selection: page.selection.trim().slice(0, MAX_LENGTH.selection),
    ...typed,
  };
}
