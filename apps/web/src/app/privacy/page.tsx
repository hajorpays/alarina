import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { PrivacyView } from './privacy-view';

export const metadata: Metadata = { title: 'Your privacy' };

export default function PrivacyPage() {
  return (
    <PageShell>
      <PrivacyView />
    </PageShell>
  );
}
