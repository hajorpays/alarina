import type { Metadata } from 'next';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';
import { InvitationFlow } from './invitation-flow';

// Generic title: a shared screen or browser history must not reveal what this page is about.
export const metadata: Metadata = { title: 'Private invitation' };

export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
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
        <InvitationFlow token={token} />
      </FlowShell>
    </>
  );
}
