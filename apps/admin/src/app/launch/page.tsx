'use client';

import { RequireSection } from '@/components/shell/page';
import { LaunchScreen } from '@/features/launch/launch-screen';

export default function Section() {
  return (
    <RequireSection href="/launch">
      <LaunchScreen />
    </RequireSection>
  );
}
