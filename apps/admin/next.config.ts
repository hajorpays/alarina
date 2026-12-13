import type { NextConfig } from 'next';

const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';
const isDev = process.env.NODE_ENV !== 'production';

// The Content-Security-Policy is set per request with a nonce, in src/middleware.ts (ADR 0050).
const securityHeaders = [
  ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]),
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  // Staff tools: never cached by shared caches, never indexed.
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

const nextConfig: NextConfig = {
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@alarina/shared'],
  experimental: {
    // Import only the parts of these libraries a page uses (smaller bundles, faster compiles).
    optimizePackageImports: ['recharts', 'motion', 'radix-ui', 'date-fns', 'lucide-react', 'cmdk', '@tanstack/react-table'],
  },
  // Same-origin API proxy: the session cookie stays first-party and CORS is not needed.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_ORIGIN}/api/:path*` }];
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
