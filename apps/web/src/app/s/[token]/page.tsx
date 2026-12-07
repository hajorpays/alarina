import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteHeader } from '@/components/ui';
import { SetUpFlow } from './set-up-flow';

// Generic title, kept out of search engines and referrer headers: the link is private.
export const metadata: Metadata = { title: 'A private note', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** "<coordinator> set up a profile for you" (ADR 0055): nothing is shown until they say yes here. */
export default async function SetUpPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-col px-4 pb-16 pt-2 sm:pt-8">
        <SetUpFlow token={token} />
      </main>
    </>
  );
}
