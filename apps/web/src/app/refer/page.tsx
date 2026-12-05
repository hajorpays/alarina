import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { ReferView } from './refer-view';

export const metadata: Metadata = { title: 'Referrals' };

export default function ReferPage() {
  return (
    <PageShell>
      <ReferView />
    </PageShell>
  );
}
