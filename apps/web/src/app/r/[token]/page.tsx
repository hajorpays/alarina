import type { Metadata } from 'next';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';
import { ReferralLinkFlow } from './referral-link-flow';

export const metadata: Metadata = { title: 'Private referral' };

export default async function ReferralLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <>
      <SiteHeader />
      <FlowShell
        title={
          <>
            A private note, <em>just for you.</em>
          </>
        }
        discreet
      >
        <ReferralLinkFlow token={token} />
      </FlowShell>
    </>
  );
}
