import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { StaffTwoFactorGate } from '@/components/staff-two-factor-gate';
import { AnalyticsView } from './analytics-view';

export const metadata: Metadata = { title: 'Pilot analytics' };

export default function AnalyticsPage() {
  return (
    <PageShell wide>
      <StaffTwoFactorGate>
        <AnalyticsView />
      </StaffTwoFactorGate>
    </PageShell>
  );
}
