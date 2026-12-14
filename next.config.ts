import type { NextConfig } from "next";

/**
 * Set by `npm run cf:build`. Cloudflare Workers can't run Cache Components yet
 * (see https://github.com/opennextjs/opennextjs-cloudflare/pull/1318), so that
 * build renders every page on request instead. The app uses no "use cache", so
 * nothing else changes.
 */
const workers = process.env.WORKERS_BUILD === "1";

const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone, used by the Docker image.
  output: "standalone",
  // PGlite loads its WebAssembly files from its own folder, so it must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  cacheComponents: !workers,
  partialPrefetching: !workers,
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
