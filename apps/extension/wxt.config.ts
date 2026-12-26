import { defineConfig } from "wxt";

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "Second Brain",
    description: "Save pages, selections and posts to your Second Brain.",
  },
});
