import { isX, type SaveItemInput, xPostId } from "@sb/shared";
import { showFailed, showSaved, showSaving } from "./badge";
import { isSavable, type Page, readPage, toSaveInput } from "./page";
import { alreadySaved, save } from "./save";
import { readPost } from "./x-tab";

// Saves without the popup: the right-click menu and the shortcut. The badge is the reply.

const MENU: Browser.contextMenus.CreateProperties[] = [
  {
    id: "page",
    title: "Save page to Second Brain",
    contexts: ["page", "image", "video", "audio"],
  },
  {
    id: "selection",
    title: "Save selection to Second Brain",
    contexts: ["selection"],
  },
  {
    id: "link",
    title: "Save link to Second Brain",
    contexts: ["link"],
    targetUrlPatterns: ["http://*/*", "https://*/*"],
  },
  {
    id: "post",
    title: "Save this post to Second Brain",
    contexts: ["page", "selection", "link", "image", "video", "audio"],
    documentUrlPatterns: ["https://x.com/*", "https://twitter.com/*"],
  },
];

export function listenForMenuAndShortcut() {
  // Chrome remembers the menu, so it is only built when the extension changes.
  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.removeAll(() => {
      for (const item of MENU) browser.contextMenus.create(item);
    });
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (!tab) return;
    void saveSilently(tab, () => {
      switch (info.menuItemId) {
        case "link":
          return linkOf(info);
        case "post":
          return postOf(tab, info);
        case "selection":
          return postOrPageOf(tab, info);
        default:
          return pageOf(tab, info);
      }
    });
  });

  browser.commands.onCommand.addListener((command, tab) => {
    if (command === "save-page" && tab) {
      void saveSilently(tab, () => postOrPageOf(tab));
    }
  });
}

type Tab = Browser.tabs.Tab;
type ClickInfo = Browser.contextMenus.OnClickData;

type Reading =
  /** `remark` is something the user should know if it is saved. */
  { input: SaveItemInput; remark?: string } | { problem: string };

const NOT_A_PAGE: Reading = { problem: "This page can't be saved." };

async function saveSilently(tab: Tab, read: () => Promise<Reading>) {
  const tabId = tab.id;
  if (tabId === undefined) return;

  await showSaving(tabId);
  const reading = await read();
  if ("problem" in reading) return showFailed(tabId, reading.problem);

  const outcome = await save(reading.input);
  switch (outcome.kind) {
    case "saved":
      return showSaved(
        tabId,
        [alreadySaved(outcome.result) ?? "Saved", reading.remark]
          .filter(Boolean)
          .join(". "),
      );
    case "disconnected":
      return showFailed(tabId, "Not saved. Click to connect Second Brain.");
    case "failed":
      return showFailed(tabId, `Not saved. ${outcome.message}`);
  }
}

/** Only the address: the server reads the linked page itself. */
async function linkOf({ linkUrl }: ClickInfo): Promise<Reading> {
  return isSavable(linkUrl) ? { input: { url: linkUrl } } : NOT_A_PAGE;
}

async function pageOf(tab: Tab, info?: ClickInfo): Promise<Reading> {
  const page = await readPage(tab);
  return page ? { input: withSelection(page, info) } : NOT_A_PAGE;
}

/** On X, the post under the cursor. Everywhere else, and next to the posts, the page. */
async function postOrPageOf(tab: Tab, info?: ClickInfo): Promise<Reading> {
  const post = isX(tab.url) && (await underCursor(tab, info));
  return post || pageOf(tab, info);
}

async function postOf(tab: Tab, info: ClickInfo): Promise<Reading> {
  const post = await underCursor(tab, info);
  if (post) return post;
  return xPostId(tab.url ?? "")
    ? pageOf(tab, info)
    : { problem: "Not saved. Right-click on the post itself." };
}

/** Null if the cursor isn't on a post. If the post can't be read, its address will do. */
async function underCursor(
  tab: Tab,
  info?: ClickInfo,
): Promise<Reading | null> {
  if (tab.id === undefined) return null;
  const post = await readPost(tab.id, info ? "menu" : "hover");
  if (!post) return null;
  if (post !== "unreadable") {
    return {
      input: withSelection(post, info),
      remark: post.text ? undefined : "No text could be read from the post",
    };
  }
  const url = [info?.linkUrl, tab.url].find((url) => url && xPostId(url));
  return url
    ? { input: { url }, remark: "Only the link: the post couldn't be read" }
    : { problem: "Not saved. Open the post, then save the page." };
}

function withSelection(page: Page, info?: ClickInfo): SaveItemInput {
  if (info?.selectionText && (info.frameId || !page.selection)) {
    // The capture only sees the top frame. Chrome's copy of the selection covers embedded
    // frames and PDFs too, but without line breaks.
    page.selection = info.selectionText;
  }
  return toSaveInput(page);
}
