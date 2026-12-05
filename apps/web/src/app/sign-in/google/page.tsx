import type { Metadata } from 'next';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';
import { safeNext } from '@/lib/navigation';
import { GoogleConsent } from './google-consent';

export const metadata: Metadata = { title: 'Create your account' };

export default async function GoogleConsentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const next = safeNext((await searchParams).next);
  return (
    <>
      <SiteHeader />
      <FlowShell
        title={
          <>
            Love finds you through <em>your people.</em>
          </>
        }
        photos={['womanBraids', 'manSmile']}
      >
        <div className="glass-strong rounded-[30px] p-6 sm:p-8">
          <GoogleConsent next={next} />
        </div>
      </FlowShell>
    </>
  );
}
