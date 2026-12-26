import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineConfig } from "vitest/config";

// Variables that are already set win, so CI can point these tests at its own database.
const envFile = "apps/web/.env.local";
if (existsSync(envFile)) loadEnvFile(envFile);

export default defineConfig({
  test: {
    include: ["supabase/tests/**/*.test.ts"],
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
