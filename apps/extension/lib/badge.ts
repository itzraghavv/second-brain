// The badge on the toolbar icon: the only sign of a save made without the popup.

const DONE_MS = 3000;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

export function showSaving(tabId: number) {
  return show(tabId, "…", "#62626b", "Saving…");
}

export async function showSaved(tabId: number, message: string) {
  await show(tabId, "✓", "#17703a", message);
  timers.set(
    tabId,
    setTimeout(() => void clearBadge(tabId), DONE_MS),
  );
}

/** Stays until the next save, the popup or another page, so the reason can be read. */
export function showFailed(tabId: number, reason: string) {
  return show(tabId, "✗", "#b42318", reason);
}

export function clearBadge(tabId: number) {
  return show(tabId, "", "#62626b", "");
}

async function show(tabId: number, text: string, color: string, title: string) {
  clearTimeout(timers.get(tabId));
  timers.delete(tabId);
  try {
    await Promise.all([
      browser.action.setBadgeText({ tabId, text }),
      browser.action.setBadgeBackgroundColor({ tabId, color }),
      browser.action.setBadgeTextColor({ tabId, color: "#ffffff" }),
      // An empty title brings back the extension's name.
      browser.action.setTitle({ tabId, title }),
    ]);
  } catch {
    // The tab was closed.
  }
}
