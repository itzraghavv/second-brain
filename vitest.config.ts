import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "packages/*/src/**/*.test.ts",
      "apps/*/**/*.test.ts",
      "eval/src/**/*.test.ts",
    ],
    // These need a database: `pnpm test:db` runs them.
    exclude: [...configDefaults.exclude, "**/*.db.test.ts"],
  },
});
