import { listenForConnection } from "../lib/connection";
import { listenForSaves } from "../lib/save";
import { listenForMenuAndShortcut } from "../lib/silent-save";

// Chrome stops this script when it is idle and starts it again for an event, so every
// listener is added right away.
export default defineBackground(() => {
  listenForConnection();
  listenForSaves();
  listenForMenuAndShortcut();
});
