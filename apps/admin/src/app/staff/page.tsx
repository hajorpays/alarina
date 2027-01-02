'use client';

import { Page, RequireSection } from '@/components/shell/page';
import { Staff } from '@/features/staff/staff';

export default function Section() {
  return (
    <RequireSection href="/staff">
      <Page title="Staff">
        <Staff />
      </Page>
    </RequireSection>
  );
}
