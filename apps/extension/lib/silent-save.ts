import type { SaveItemInput } from "@sb/shared";
import { showFailed, showSaved, showSaving } from "./badge";
import { isSavable, readPage, toSaveInput } from "./page";
import { alreadySaved, save } from "./save";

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
    if (info.menuItemId === "link") void saveSilently(tab, () => linkOf(info));
    else void saveSilently(tab, () => pageOf(tab, info));
  });

  browser.commands.onCommand.addListener((command, tab) => {
    if (command === "save-page" && tab) {
      void saveSilently(tab, () => pageOf(tab));
    }
  });
}

type Tab = Browser.tabs.Tab;
type ClickInfo = Browser.contextMenus.OnClickData;

async function saveSilently(
  tab: Tab,
  read: () => Promise<SaveItemInput | null>,
) {
  const tabId = tab.id;
  if (tabId === undefined) return;

  await showSaving(tabId);
  const input = await read();
  if (!input) return showFailed(tabId, "This page can't be saved.");

  const outcome = await save(input);
  switch (outcome.kind) {
    case "saved":
      return showSaved(tabId, alreadySaved(outcome.result) ?? "Saved");
    case "disconnected":
      return showFailed(tabId, "Not saved. Click to connect Second Brain.");
    case "failed":
      return showFailed(tabId, `Not saved. ${outcome.message}`);
  }
}

/** Only the address: the server reads the linked page itself. */
async function linkOf({ linkUrl }: ClickInfo): Promise<SaveItemInput | null> {
  return isSavable(linkUrl) ? { url: linkUrl } : null;
}

async function pageOf(
  tab: Tab,
  info?: ClickInfo,
): Promise<SaveItemInput | null> {
  const page = await readPage(tab);
  if (!page) return null;
  if (info?.selectionText && (info.frameId || !page.selection)) {
    // The capture only sees the top frame. Chrome's copy of the selection covers embedded
    // frames and PDFs too, but without line breaks.
    page.selection = info.selectionText;
  }
  return toSaveInput(page);
}
