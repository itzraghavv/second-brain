import { listenForConnection } from "../lib/connection";

// Saving, context menus and the shortcut are added in PR 6.
export default defineBackground(() => {
  listenForConnection();
});
