'use client';

import { RequireSection } from '@/components/shell/page';
import { Settings } from '@/features/settings/settings';

export default function SettingsPage() {
  return (
    <RequireSection href="/settings">
      <Settings />
    </RequireSection>
  );
}
