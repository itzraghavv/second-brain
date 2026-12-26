// Covers everything except apps/web, which has its own Next.js config.
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    // TypeScript already reports undefined names, and knows WXT's globals.
    rules: { "no-undef": "off" },
  },
  globalIgnores([
    "**/node_modules/**",
    "**/.next/**",
    "**/.output/**",
    "**/.wxt/**",
    "**/next-env.d.ts",
  ]),
]);
