'use client';

import { RequireSection } from '@/components/shell/page';
import { VerificationView } from '@/features/verification/verification-view';

export default function Section() {
  return (
    <RequireSection href="/verification">
      <VerificationView />
    </RequireSection>
  );
}
