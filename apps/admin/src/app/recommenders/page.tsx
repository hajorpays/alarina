'use client';

import { RequireSection } from '@/components/shell/page';
import { RecommendersScreen } from '@/features/recommenders/recommenders-screen';

export default function Section() {
  return (
    <RequireSection href="/recommenders">
      <RecommendersScreen />
    </RequireSection>
  );
}
