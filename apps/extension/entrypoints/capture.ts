import { capture } from "../lib/capture";

// Injected into the current tab when the user saves it. The result goes back to the caller.
export default defineUnlistedScript(() => capture(document));
