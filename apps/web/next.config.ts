import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // These packages ship TypeScript source, so Next.js compiles them.
  transpilePackages: ["@sb/core", "@sb/shared"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
