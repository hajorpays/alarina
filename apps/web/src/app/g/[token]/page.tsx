import type { Metadata } from 'next';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';
import { GuestStatus } from './guest-status';

export const metadata: Metadata = {
  title: 'Your invitation',
  // A private link: keep it out of search engines and referrer headers.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function GuestStatusPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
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
          <GuestStatus token={token} />
        </div>
      </FlowShell>
    </>
  );
}
