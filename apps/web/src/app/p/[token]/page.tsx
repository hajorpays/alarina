import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppLink } from '@/components/app-link';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';

// Generic title, kept out of search engines and referrer headers: the link is private.
export const metadata: Metadata = { title: 'A private invitation', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** A pass link (ADR 0049): a friend's pass to look through their circle. It starts in the app, on your yes. */
export default async function PassLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();
  return (
    <>
      <SiteHeader />
      <FlowShell title={<>Love finds you through <em>your people.</em></>} discreet>
        <AppLink
          kicker="A private invitation"
          heading="A friend saved you a pass to their circle."
          steps={['Get the MyAlárinà app and sign up.', 'Tap this link again.', 'Add your details and a photo, then say yes to start your pass.']}
          appHref={`alarina://p/${token}`}
        />
      </FlowShell>
    </>
  );
}
