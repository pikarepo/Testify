import os from 'node:os';
import path from 'node:path';
import type { NextConfig } from 'next';

/**
 * Next blocks dev assets from origins other than the one the server started
 * with. A phone testing the dev server over the LAN would get server-rendered
 * HTML with no hydration (every button dead), so allow this machine's LAN
 * addresses and anything listed in ALLOWED_DEV_ORIGINS.
 */
function devOrigins(): string[] {
  const fromEnv = (process.env.ALLOWED_DEV_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const localAddresses = Object.values(os.networkInterfaces())
    .flat()
    .filter(
      (entry): entry is NonNullable<typeof entry> =>
        entry !== undefined && entry.family === 'IPv4' && !entry.internal,
    )
    .map((entry) => entry.address);

  return [...new Set([...fromEnv, ...localAddresses])];
}

const nextConfig: NextConfig = {
  allowedDevOrigins: devOrigins(),
  /* config options here */
  experimental: {
    agentFeedback: true,
    // Rewrite barrel imports to the exact modules used, so a page that needs
    // one icon or one hook does not pull the whole library into its chunk.
    optimizePackageImports: ['lucide-react', 'app-frontend'],
  },
  // The shared SDK talks to same-origin `/api`; forward it to the service.
  async rewrites() {
    const origin = process.env.API_ORIGIN ?? 'http://localhost:8000';
    return [{ source: '/api/:path*', destination: `${origin}/api/:path*` }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // `next` is symlinked from the monorepo root store, so Turbopack needs
    // that directory in its filesystem root to resolve it.
    root: path.join(__dirname, '../..'),
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
