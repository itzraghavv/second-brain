import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Variables that are already set win, so CI can point these tests at its own database.
const envFile = "apps/web/.env.local";
if (existsSync(envFile)) loadEnvFile(envFile);

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("apps/web/src", import.meta.url)),
      // Next.js provides this. It only guards client bundles, so a test can do without.
      "server-only": fileURLToPath(
        new URL("supabase/tests/empty.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: [
      "supabase/tests/**/*.test.ts",
      "apps/web/src/**/*.db.test.ts",
      "eval/src/**/*.db.test.ts",
    ],
    // Some tests claim whatever is queued, also the saves of a test running next to them.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
