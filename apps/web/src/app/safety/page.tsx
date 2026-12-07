import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { StaffTwoFactorGate } from '@/components/staff-two-factor-gate';
import { AppealsQueue } from './appeals-queue';
import { SafetyConsole } from './safety-console';

export const metadata: Metadata = { title: 'Safety review' };

export default function SafetyPage() {
  return (
    <PageShell wide>
      <StaffTwoFactorGate>
        <div className="flex flex-col gap-10">
          <SafetyConsole />
          <AppealsQueue />
        </div>
      </StaffTwoFactorGate>
    </PageShell>
  );
}
