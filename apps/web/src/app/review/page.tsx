import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { ReviewQueue } from './review-queue';

export const metadata: Metadata = { title: 'Verification review' };

export default function ReviewPage() {
  return (
    <PageShell wide>
      <ReviewQueue />
    </PageShell>
  );
}
