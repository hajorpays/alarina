import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppLink } from '@/components/app-link';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Add a friend', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** A friend code link: opens Add Friends in the app with the code filled in. */
export default async function FriendCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[0-9A-Za-z]{8}$/.test(code)) notFound();
  const pretty = `${code.slice(0, 4)}-${code.slice(4)}`.toUpperCase();
  return (
    <>
      <SiteHeader />
      <FlowShell title={<>Love finds you through <em>your people.</em></>} discreet>
        <AppLink
          kicker="Add a friend"
          heading={`Your friend's code is ${pretty}.`}
          steps={['Get the MyAlárinà app and sign up.', 'Tap this link again, or enter the code in Add Friends.', 'You’re friends once they accept.']}
          appHref={`alarina://f/${code.toUpperCase()}`}
        />
      </FlowShell>
    </>
  );
}
