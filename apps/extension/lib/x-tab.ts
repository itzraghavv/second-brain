import type { Page } from "./page";

// The background and the popup ask our script on x.com for a post.

/** Which post: under the cursor, where the menu was opened, or the one the page is about. */
export type Which = "hover" | "menu" | "page";

export interface ReadPostMessage {
  type: "read-post";
  which: Which;
}

/** "unreadable" if there is a post, but X has changed how it looks. Null if there is none. */
export type ReadPostReply = Page | "unreadable" | null;

/** Never throws. */
export async function readPost(
  tabId: number,
  which: Which,
): Promise<ReadPostReply> {
  const ask = (): Promise<ReadPostReply> =>
    browser.tabs.sendMessage(tabId, {
      type: "read-post",
      which,
    } satisfies ReadPostMessage);
  try {
    return await ask();
  } catch {
    // Chrome doesn't add the script to tabs that were open when the extension was installed.
  }
  try {
    await browser.scripting.executeScript({
      target: { tabId },
      files: ["/content-scripts/x.js"],
    });
    return await ask();
  } catch {
    return null;
  }
}
