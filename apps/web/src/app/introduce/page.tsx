import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { IntroduceView } from './introduce-view';

export const metadata: Metadata = { title: 'Suggest two friends' };

export default function IntroducePage() {
  return (
    <PageShell>
      <IntroduceView />
    </PageShell>
  );
}
