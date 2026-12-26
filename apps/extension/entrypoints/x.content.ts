import { mainPost, postAround, readPostElement } from "../lib/x-post";
import type { ReadPostMessage, ReadPostReply } from "../lib/x-tab";

// Remembers which post the cursor is on, and reads it when the user saves. It changes
// nothing on the page.
export default defineContentScript({
  matches: ["https://x.com/*", "https://twitter.com/*"],
  main() {
    // If this script starts late, the cursor may already be on a post.
    let hovered = postAround(
      [...document.querySelectorAll(":hover")].at(-1) ?? null,
    );
    let clicked: Element | null = null;

    // Capturing, so that X can't stop these events first.
    const options = { capture: true, passive: true };
    document.addEventListener(
      "mouseover",
      (event) => (hovered = postAround(event.target)),
      options,
    );
    document.addEventListener(
      "contextmenu",
      (event) => (clicked = postAround(event.target)),
      options,
    );

    browser.runtime.onMessage.addListener(
      (message: ReadPostMessage, _sender, respond) => {
        if (message?.type !== "read-post") return;
        respond(read(message.which));
      },
    );

    function read(which: ReadPostMessage["which"]): ReadPostReply {
      const post =
        which === "page"
          ? mainPost(document)
          : which === "menu"
            ? clicked
            : // X removes posts that are scrolled out of view.
              hovered?.isConnected
              ? hovered
              : null;
      if (!post) return null;
      try {
        return readPostElement(post) ?? "unreadable";
      } catch (error) {
        console.warn("Second Brain couldn't read this post.", error);
        return "unreadable";
      }
    }
  },
});
