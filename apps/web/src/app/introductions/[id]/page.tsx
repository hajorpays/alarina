import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { IntroductionDetailView } from './introduction-detail';

export const metadata: Metadata = { title: 'Introduction' };

export default async function IntroductionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageShell backHref="/introductions" backLabel="Matches">
      <IntroductionDetailView id={id} />
    </PageShell>
  );
}
