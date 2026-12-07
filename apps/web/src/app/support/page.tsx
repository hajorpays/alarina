import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { StaffTwoFactorGate } from '@/components/staff-two-factor-gate';
import { SignOutCard } from './sign-out-card';
import { SupportQueue } from './support-queue';

export const metadata: Metadata = { title: 'Support' };

export default function SupportPage() {
  return (
    <PageShell wide>
      <StaffTwoFactorGate>
        <div className="flex flex-col gap-10">
          <SupportQueue />
          <SignOutCard />
        </div>
      </StaffTwoFactorGate>
    </PageShell>
  );
}
