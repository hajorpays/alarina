import type { Metadata } from 'next';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';
import { GuestNominateForm } from './guest-nominate-form';

export const metadata: Metadata = { title: 'Nominate a friend' };

/** Public: nominate a friend without an account (ADR 0030). */
export default function HelpAFriendPage() {
  return (
    <>
      <SiteHeader />
      <FlowShell
        title={
          <>
            Be someone&apos;s <em>alárinà.</em>
          </>
        }
        photos={['womanBraids', 'manSmile']}
      >
        <div className="glass-strong rounded-[30px] p-6 sm:p-8">
          <GuestNominateForm showDevHint={process.env.NODE_ENV === 'development'} />
        </div>
      </FlowShell>
    </>
  );
}
