import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import { Inter_Tight, Plus_Jakarta_Sans } from 'next/font/google';
import { TabBar } from '@/components/tab-bar';
import './globals.css';

// One crisp geometric sans for headlines and body. Tall x-height and open shapes stay sharp
// at small sizes on phone screens. The `vietnamese` subset carries the dot-below and tone
// letters Yoruba needs (Ẹ, ọ, ṣ, à…), so greetings render in the same face.
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  style: ['normal', 'italic'],
  variable: '--font-jakarta',
  display: 'swap',
});

// Titles: Inter Tight, a crisp display sans with tight, even punctuation (product owner,
// 2026-11-17: "more crispier fonts"). Same subsets, so Yoruba titles render in the same face.
const interTight = Inter_Tight({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  weight: ['600', '700', '800'],
  variable: '--font-headline',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'MyAlárinà — Love finds you through your people', template: '%s · MyAlárinà' },
  description:
    'Private, friend-powered introductions across Nigeria. No public profiles, no swiping. Private by default. Trusted by design. Your choice, always.',
  applicationName: 'MyAlárinà',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'MyAlárinà', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  openGraph: {
    title: 'MyAlárinà',
    description: 'Love finds you through your people. Private, friend-powered introductions.',
    siteName: 'MyAlárinà',
    type: 'website',
  },
  // Discretion: keep the product out of search results until launch.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f7fb' },
    { media: '(prefers-color-scheme: dark)', color: '#f6f7fb' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Every page renders per request, so Next.js can put this request's CSP nonce on its scripts
  // (src/middleware.ts, ADR 0050). Static pages would carry no nonce and be blocked.
  await connection();
  return (
    <html lang="en-NG" className={`${jakarta.variable} ${interTight.variable}`}>
      <body className="antialiased">
        {/* Soft colour behind every screen, so glass surfaces have something to refract. */}
        <div aria-hidden="true" className="app-backdrop" />
        {children}
        <TabBar />
      </body>
    </html>
  );
}
