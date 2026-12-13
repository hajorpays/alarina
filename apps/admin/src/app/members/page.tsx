'use client';

import { Suspense } from 'react';
import { RequireSection } from '@/components/shell/page';
import { Skeleton } from '@/components/ui/data';
import { MembersScreen } from '@/features/members/members-screen';

export default function Section() {
  return (
    <RequireSection href="/members">
      {/* useSearchParams needs a Suspense boundary (the ⌘K palette links to /members?q=…). */}
      <Suspense fallback={<Skeleton className="h-56 rounded-tile" />}>
        <MembersScreen />
      </Suspense>
    </RequireSection>
  );
}
