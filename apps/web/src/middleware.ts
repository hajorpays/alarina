import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp } from '@/lib/csp';

/**
 * A fresh nonce for every page request, put in the Content-Security-Policy that Next.js reads
 * while rendering (it adds the nonce to its own scripts) and sends to the browser (ADR 0050).
 */
export function middleware(request: NextRequest) {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const nonce = btoa(String.fromCharCode(...bytes));
  const csp = buildCsp(nonce, {
    isDev: process.env.NODE_ENV !== 'production',
    realtimeOrigin: process.env.NEXT_PUBLIC_REALTIME_ORIGIN,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not the API proxy, build assets, images or the .well-known files.
      source: '/((?!api|_next/static|_next/image|favicon.ico|\.well-known|brand|images|manifest.webmanifest).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
