import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { StaffTwoFactorGate } from '@/components/staff-two-factor-gate';
import { ReviewQueue } from './review-queue';

export const metadata: Metadata = { title: 'Verification review' };

export default function ReviewPage() {
  return (
    <PageShell wide>
      <StaffTwoFactorGate>
        <ReviewQueue />
      </StaffTwoFactorGate>
    </PageShell>
  );
}
