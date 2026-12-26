import { defineConfig } from "wxt";

// Fixes the extension's ID, which the Connect page sends the token to. It is a public
// key, so it isn't a secret. EXTENSION_ID in packages/shared is derived from it.
const PUBLIC_KEY =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA1bzSXs2P9Lw616DNf3ajXdJa88g6BUnUGu3K2GU1v/7Wzx9bobq8kq5ITusGCekqNpT1WNr8uMzrtyF3hQpfFEQHY1ANJeu/wECc2Mb+pZlJxJroTCDJTK2/dV6thGd3fv43jHUFuBDoyUJZ0pGKFo5nOB3eFHtODLkMeFfE5Lw1MxEa6YfviS59VFIvE0pXuWgU2gKNPRghqMKHhVt3/SwnCPKnuBkFMOf2fUXkGdzyHk/pTjdfHIvf8ivWMCZzWk98KUJh2hD6V/njylscqA1d3o+3sOOLxviOrnl6byWAShz6mNlBF7XTdVrMho5XIeScMwAxqWxlos2KZhjY8wIDAQAB";

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  // A function, because WXT reads .env files after this file.
  manifest: () => {
    const app = `${new URL(import.meta.env.WXT_APP_URL ?? "http://localhost:3000").origin}/*`;
    return {
      name: "Second Brain",
      description: "Save pages, selections and posts to your Second Brain.",
      key: PUBLIC_KEY,
      // activeTab gives access to a page only when the user saves it, so Chrome doesn't
      // warn that the extension can read every site.
      permissions: ["activeTab", "contextMenus", "scripting", "storage"],
      // Asked for only when the user imports their bookmarks.
      optional_permissions: ["bookmarks"],
      // Lets the extension call the API, which sends no CORS headers.
      host_permissions: [app],
      // Lets the app's Connect page send the extension its token.
      externally_connectable: { matches: [app] },
      commands: {
        "save-page": {
          description: "Save this page",
          suggested_key: { default: "Alt+Shift+S" },
        },
      },
    };
  },
});
