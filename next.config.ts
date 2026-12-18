import type { NextConfig } from "next";

/**
 * Set by `npm run cf:build`. Cloudflare Workers can't run Cache Components yet
 * (see https://github.com/opennextjs/opennextjs-cloudflare/pull/1318), so that
 * build renders every page on request instead. The app uses no "use cache", so
 * nothing else changes.
 */
const workers = process.env.WORKERS_BUILD === "1";

/**
 * Sent with every response. Browsers ignore Strict-Transport-Security over plain
 * HTTP, so a laptop or LAN install on http:// is unaffected. The content security
 * policy only covers framing, plugins, <base> and form targets: limiting scripts
 * would need a nonce on every Next.js inline script.
 */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
  },
];

const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone, used by the Docker image.
  output: "standalone",
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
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
