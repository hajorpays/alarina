'use client';

import { Page, RequireSection } from '@/components/shell/page';
import { AuditLog } from '@/features/audit/audit-log';

export default function Section() {
  return (
    <RequireSection href="/audit">
      <Page title="Audit log" sub="Every staff action, as it happened.">
        <AuditLog />
      </Page>
    </RequireSection>
  );
}
