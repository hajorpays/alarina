import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageShell } from '@/components/page-shell';
import { MatchmakingView } from './matchmaking-view';
import { FormSkeleton } from '@/components/skeleton';

export const metadata: Metadata = { title: 'Your matchmaking' };

export default function MatchmakingPage() {
  return (
    <PageShell>
      <Suspense fallback={<FormSkeleton fields={3} />}>
        <MatchmakingView />
      </Suspense>
    </PageShell>
  );
}
