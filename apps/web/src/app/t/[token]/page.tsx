import type { Metadata } from 'next';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';
import { TrustInviteFlow } from './trust-invite-flow';

export const metadata: Metadata = { title: 'Trusted circle invitation' };

export default async function TrustInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <>
      <SiteHeader />
      <FlowShell
        title={
          <>
            A friend trusts <em>your judgement.</em>
          </>
        }
        discreet
      >
        <TrustInviteFlow token={token} showDevHint={process.env.NODE_ENV === 'development'} />
      </FlowShell>
    </>
  );
}
