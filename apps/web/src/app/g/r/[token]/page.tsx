import type { Metadata } from 'next';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';
import { GuestRecommendationStatus } from './guest-recommendation-status';

export const metadata: Metadata = {
  title: 'Your recommendation',
  // A private link: keep it out of search engines and referrer headers.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function GuestRecommendationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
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
        <GuestRecommendationStatus token={token} />
      </FlowShell>
    </>
  );
}
