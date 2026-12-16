import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppLink } from '@/components/app-link';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';

// Generic title, kept out of search engines and referrer headers: the link is private.
export const metadata: Metadata = { title: 'A private invitation', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** A circle join link (ADR 0041). Joining happens in the app, where opening the link is your yes. */
export default async function CircleLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();
  return (
    <>
      <SiteHeader />
      <FlowShell title={<>Love finds you through <em>your people.</em></>} discreet>
        <AppLink
          kicker="A private invitation"
          heading="A friend wants you in their circle."
          steps={['Get the MyAlárinà app and sign up.', 'Tap this link again to join.', 'Add your details and a photo. Nobody sees you until then.']}
          appHref={`alarina://c/${token}`}
        />
      </FlowShell>
    </>
  );
}
