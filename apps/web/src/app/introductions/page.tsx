import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { IntroductionsView } from './introductions-view';

export const metadata: Metadata = { title: 'Introductions' };

export default function IntroductionsPage() {
  return (
    <PageShell>
      <IntroductionsView />
    </PageShell>
  );
}
