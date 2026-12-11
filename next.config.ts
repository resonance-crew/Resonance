import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { securityHeaders } from './src/lib/api/securityHeaders';
import { playgroundHeaders } from './src/lib/playground/flag';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // A second dev server in this checkout (the release screenshots' stack,
  // scripts/visual) builds into its own folder: two `next dev`s sharing
  // `.next` overwrite each other's chunks and answer 404s.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // …and its own tsconfig, which `next dev` adds that folder's types to, so the
  // tracked tsconfig.json is never rewritten.
  typescript: { tsconfigPath: process.env.NEXT_TSCONFIG_PATH || 'tsconfig.json' },
  // …and keeps every page it compiled: by default `next dev` drops a page left unasked for a while,
  // and the screenshots ask for the same pages again on each device — a full web run compiled
  // /[locale]/home ten times, 316 s of compiling in all (run 20261122-011120). Only that stack sets
  // VISUAL_KEEP_PAGES (scripts/visual/stack.ts); a build, production and `npm run dev` never see it.
  ...(process.env.VISUAL_KEEP_PAGES === '1' ? { onDemandEntries: { maxInactiveAge: 24 * 60 * 60 * 1000, pagesBufferLength: 1000 } } : {}),

  // ── Prevent Webpack from vendor-chunking Firebase on the server ──────
  // Next.js 15 (Webpack) generates vendor chunks named after the package
  // scope, e.g. `vendor-chunks/@firebase.js`. The `@` in the scoped name
  // causes a require-path mismatch at runtime → "Cannot find module
  // './vendor-chunks/@firebase.js'".  Marking these as external tells
  // Next.js to resolve them via Node's native `require()` instead of
  // bundling, which handles scoped packages correctly.
  serverExternalPackages: ['firebase', 'firebase-admin'],

  // ── How long stale ISR HTML may still be served ──────────────────────
  // A page past its `revalidate` is served stale while it regenerates in
  // the background (s-maxage=<revalidate>, stale-while-revalidate=
  // <expireTime − revalidate>). Next's default is a year, so the first
  // visitor to a card nobody opened for months got months-old HTML: a story
  // since edited — or made private or deleted by a write no server saw
  // (older app builds still write straight to Firestore) — reached crawlers
  // and readers without JavaScript. A day bounds that; past it the visit
  // renders fresh, costing that one visitor a server render (the card
  // page's is one card and one author read). An hour would make the landing
  // page (revalidate 3600) block a visitor on every regeneration; at a day
  // it keeps regenerating in the background, and the profile's daily
  // backstop simply renders fresh once it is a day old.
  expireTime: 86400,

  // The policy pages read their Markdown from docs/legal (src/lib/legal); a
  // card's link-preview image reads its static fonts (src/lib/linkImage/fonts,
  // ~7 MB, read only by this route) from disk.
  outputFileTracingIncludes: {
    '/[locale]/privacy': ['./docs/legal/**/*'],
    '/[locale]/terms': ['./docs/legal/**/*'],
    '/[locale]/support': ['./docs/legal/**/*'],
    '/api/og/card/[id]': ['./src/lib/linkImage/fonts/*.ttf'],
  },

  // ── Security headers on every response (see src/lib/api/securityHeaders) ──
  // No framing by other origins, no MIME sniffing, a short referrer, no
  // device access; the Content-Security-Policy is report-only for now.
  // No "X-Powered-By: Next.js": nothing gained by naming the stack.
  poweredByHeader: false,
  // No image optimizer: nothing here draws next/image (pictures are plain
  // <img>, already resized where they are stored), and left on with its
  // defaults /_next/image would resize any local path under any query, width
  // and quality for anyone — billed work no page asks for. The patterns are a
  // backstop for an optimizer that reads them whatever `unoptimized` says:
  // only build-time media (there is none), one quality, no remote host.
  images: {
    unoptimized: true,
    localPatterns: [{ pathname: '/_next/static/media/**', search: '' }],
    remotePatterns: [],
    qualities: [75],
  },
  async headers() {
    return [
      // The playground's deployment (NEXT_PUBLIC_PLAYGROUND=1, for the team and friends) tells every crawler to keep
      // out of every response, pages, APIs and files alike (src/lib/playground/flag.ts); nothing anywhere else.
      { source: '/:path*', headers: [...securityHeaders(process.env), ...playgroundHeaders(process.env)] },
      // The landing stage's paper puppets: every URL carries its picture's content version (`?v=`, written by
      // `npm run mascots:cast`), so a browser keeps each one for good instead of asking again on every visit.
      { source: '/mascots/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      // The 小紙團 stickers (round 22): every URL carries its file's `?v=` (src/lib/stickers/catalog.ts) — except the
      // catalog itself, which a build that bundles an older one reads for the packs it lacks.
      { source: '/stickers/catalog.json', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }] },
      { source: '/stickers/:pack/:file', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      // iOS Universal Links (round 23 §7): Apple reads this extensionless file as JSON only — served from public/
      // without a redirect on both hosts (vercel.json spares /.well-known; src/lib/site.test.ts).
      { source: '/.well-known/apple-app-site-association', headers: [{ key: 'Content-Type', value: 'application/json' }] },
    ];
  },
};

export default withNextIntl(nextConfig);
