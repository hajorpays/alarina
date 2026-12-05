import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { RecommendationsManager } from './recommendations-view';

export const metadata: Metadata = { title: 'Recommendations' };

export default function RecommendationsPage() {
  return (
    <PageShell backHref="/matchmaking" backLabel="Matchmaking">
      <RecommendationsManager />
    </PageShell>
  );
}
