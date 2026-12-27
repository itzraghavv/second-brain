import { ApiError, type SaveItemInput, type SaveItemResult } from "@sb/shared";
import { APP_URL } from "./app-url";
import { getApi } from "./connection";

export type SaveOutcome =
  | { kind: "saved"; result: SaveItemResult }
  /** The extension isn't connected, or its token was refused. */
  | { kind: "disconnected" }
  | { kind: "failed"; message: string };

/** Saves an item and never throws. */
export async function save(input: SaveItemInput): Promise<SaveOutcome> {
  try {
    const api = await getApi();
    if (!api) return { kind: "disconnected" };
    return { kind: "saved", result: await api.saveItem(input) };
  } catch (error) {
    if (error instanceof ApiError) {
      return error.status === 401
        ? { kind: "disconnected" }
        : { kind: "failed", message: error.message };
    }
    // fetch throws a TypeError if there is no answer at all.
    if (error instanceof TypeError) {
      return {
        kind: "failed",
        message: `Couldn't reach ${new URL(APP_URL).host}. Try again.`,
      };
    }
    console.error(error);
    return { kind: "failed", message: "Something went wrong. Try again." };
  }
}

// The popup asks the background to save, because Chrome destroys the popup, and any
// request it is making, as soon as the user clicks elsewhere.

interface SaveMessage {
  type: "save";
  input: SaveItemInput;
}

/** For the popup. */
export function requestSave(input: SaveItemInput): Promise<SaveOutcome> {
  const message: SaveMessage = { type: "save", input };
  return browser.runtime.sendMessage(message);
}

/** For the background. */
export function listenForSaves() {
  browser.runtime.onMessage.addListener(
    (message: SaveMessage, sender, respond) => {
      // Our script on x.com could send messages too, and runs next to the site's own code.
      if (sender.origin !== location.origin) return;
      if (message?.type !== "save") return;
      void save(message.input).then(respond);
      return true; // Keeps the channel open until respond is called.
    },
  );
}

/** "Already saved on 27 Dec 2026", or null if the page is new. */
export function alreadySaved({
  item,
  duplicate,
}: SaveItemResult): string | null {
  if (!duplicate) return null;
  const date = new Date(item.savedAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `Already saved on ${date}`;
}
