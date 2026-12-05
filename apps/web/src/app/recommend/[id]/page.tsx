import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { RecommendForm } from './recommend-form';

export const metadata: Metadata = { title: 'Write a recommendation' };

export default async function RecommendPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageShell>
      <RecommendForm trustId={id} />
    </PageShell>
  );
}
