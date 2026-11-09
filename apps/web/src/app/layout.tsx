import type { Metadata, Viewport } from 'next';
import { Fraunces, Inter } from 'next/font/google';
import './globals.css';

const fraunces = Fraunces({ subsets: ['latin'], variable: '--font-fraunces', display: 'swap' });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Alárinà — Love finds you through your people', template: '%s · Alárinà' },
  description:
    'Private, friend-powered introductions in Lagos. No public profiles, no swiping. Private by default. Trusted by design. Your choice, always.',
  manifest: '/manifest.webmanifest',
  // Discretion: keep the product out of search results until launch.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#faf7f2',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG" className={`${fraunces.variable} ${inter.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
