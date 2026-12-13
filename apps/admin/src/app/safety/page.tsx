'use client';

import { RequireSection } from '@/components/shell/page';
import { SafetyScreen } from '@/features/safety/safety-screen';

export default function Section() {
  return (
    <RequireSection href="/safety">
      <SafetyScreen />
    </RequireSection>
  );
}
