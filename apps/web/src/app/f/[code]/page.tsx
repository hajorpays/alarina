import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppLink } from '@/components/app-link';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Add a friend', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** A friend's link (ADR 0070): opens Add a Friend in the app, one tap from a request. */
export default async function FriendCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[0-9A-Za-z]{8}$/.test(code)) notFound();
  return (
    <>
      <SiteHeader />
      <FlowShell title={<>Love finds you through <em>your people.</em></>} discreet>
        <AppLink
          kicker="Add a friend"
          heading="A friend wants to add you."
          steps={['Get the MyAlárinà app and sign up.', 'Tap this link again, then Send Friend Request.', 'You’re friends once they accept.']}
          appHref={`alarina://f/${code.toUpperCase()}`}
        />
      </FlowShell>
    </>
  );
}
