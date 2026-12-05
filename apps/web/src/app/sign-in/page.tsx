import type { Metadata } from 'next';
import { FlowShell } from '@/components/flow-shell';
import { StockPhoto } from '@/components/stock';
import { SiteHeader } from '@/components/ui';
import { safeNext } from '@/lib/navigation';
import { SignInFlow } from './sign-in-flow';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = safeNext(params.next);
  const googleError = typeof params.google === 'string' ? params.google : undefined;
  const initialPurpose =
    params.mode === 'reset' ? 'reset' : params.mode === 'create' ? 'create' : 'signin';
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
        <div
          className="relative -mx-4 h-64 overflow-hidden sm:mx-0 sm:rounded-[32px] lg:hidden"
          aria-hidden="true"
        >
          <StockPhoto name="coupleHug" priority sizes="(max-width: 640px) 100vw, 512px" />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/50 to-transparent" />
        </div>
        <div className="glass-strong relative z-10 -mt-10 rounded-[30px] p-6 sm:p-8 lg:mt-0">
          <SignInFlow
            showDevHint={process.env.NODE_ENV === 'development'}
            next={next}
            googleError={googleError}
            initialPurpose={initialPurpose}
          />
        </div>
      </FlowShell>
    </>
  );
}
