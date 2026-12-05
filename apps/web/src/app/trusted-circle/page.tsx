import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { TrustedCircleManager } from './trusted-circle-view';

export const metadata: Metadata = { title: 'Trusted circle' };

export default function TrustedCirclePage() {
  return (
    <PageShell>
      <TrustedCircleManager />
    </PageShell>
  );
}
