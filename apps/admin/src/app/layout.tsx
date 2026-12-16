import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Inter_Tight, Plus_Jakarta_Sans } from 'next/font/google';
import { Providers } from '@/components/providers';
import { Frame } from '@/components/shell/frame';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const interTight = Inter_Tight({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  weight: ['600', '700', '800'],
  variable: '--font-headline',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'MyAlárinà Admin', template: '%s · MyAlárinà Admin' },
  applicationName: 'MyAlárinà Admin',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#e9e7e4' },
    { media: '(prefers-color-scheme: dark)', color: '#1b1a1c' },
  ],
  width: 'device-width',
  initialScale: 1,
  // Content runs under the notch and home indicator; bars pad with env(safe-area-inset-*).
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Reading the request headers renders every page per request, so Next.js can put this
  // request's CSP nonce on its scripts (src/middleware.ts, ADR 0050).
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en-NG" className={`${jakarta.variable} ${interTight.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh">
        <div aria-hidden="true" className="room" />
        <Providers nonce={nonce}>
          <Frame>{children}</Frame>
        </Providers>
      </body>
    </html>
  );
}
