import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { StaffTwoFactorGate } from '@/components/staff-two-factor-gate';
import { PauseSwitches } from './pause-switches';

export const metadata: Metadata = { title: 'Pause switches' };

export default function OperationsPage() {
  return (
    <PageShell wide>
      <StaffTwoFactorGate>
        <PauseSwitches />
      </StaffTwoFactorGate>
    </PageShell>
  );
}
