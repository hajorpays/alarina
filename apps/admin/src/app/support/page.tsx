'use client';

import { RequireSection } from '@/components/shell/page';
import { SupportSection } from '@/features/support/support-section';

export default function Section() {
  return (
    <RequireSection href="/support">
      <SupportSection />
    </RequireSection>
  );
}
