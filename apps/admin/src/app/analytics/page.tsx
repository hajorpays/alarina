'use client';

import { RequireSection } from '@/components/shell/page';
import { AnalyticsScreen } from '@/features/analytics/analytics-screen';

export default function Section() {
  return (
    <RequireSection href="/analytics">
      <AnalyticsScreen />
    </RequireSection>
  );
}
