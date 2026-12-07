import type { NextConfig } from 'next';

const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';

const isDev = process.env.NODE_ENV !== 'production';

// The Content-Security-Policy is set per request with a nonce, in src/middleware.ts (ADR 0050).
const securityHeaders = [
  ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]),
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Invitation, circle, pass and guest links carry tokens in the URL: never leak them via Referer.
  { key: 'Referrer-Policy', value: 'no-referrer' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (set in apps/web/Dockerfile). Off by default
  // because it creates symlinks, which Windows blocks without Developer Mode.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  // Optional separate build folder, so a second local copy (pointed at another API) can run
  // beside an existing `next start` without overwriting its `.next`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@alarina/shared'],
  // Same-origin API proxy: the session cookie stays first-party and CORS is not needed in the browser.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_ORIGIN}/api/:path*` }];
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
