'use client';

import { RequireSection } from '@/components/shell/page';
import { CirclesScreen } from '@/features/circles/circles-screen';

export default function Section() {
  return (
    <RequireSection href="/circles">
      <CirclesScreen />
    </RequireSection>
  );
}
