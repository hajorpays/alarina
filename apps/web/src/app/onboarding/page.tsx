import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';
import { OnboardingFlow } from './onboarding-flow';
import { FormSkeleton } from '@/components/skeleton';

export const metadata: Metadata = { title: 'Set up matchmaking' };

export default function OnboardingPage() {
  return (
    <>
      <SiteHeader
        right={
          <Link
            href="/home"
            className="text-subheadline font-semibold text-ink-soft underline-offset-4 hover:text-ink hover:underline"
          >
            Save and exit
          </Link>
        }
      />
      <FlowShell
        title={
          <>
            A few questions, <em>then we look for you.</em>
          </>
        }
        photos={['womanSmile', 'manGlasses']}
      >
        <Suspense fallback={<FormSkeleton />}>
          <OnboardingFlow />
        </Suspense>
      </FlowShell>
    </>
  );
}
