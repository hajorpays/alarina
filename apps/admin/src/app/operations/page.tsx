'use client';

import { GitBranch, Mailbox, Radio, ToggleRight } from 'lucide-react';
import { useState } from 'react';
import type { PauseView } from '@alarina/shared';
import { Page, RequireSection } from '@/components/shell/page';
import { Chip } from '@/components/ui/controls';
import { PillTabs } from '@/components/ui/tabs';
import { useApi } from '@/lib/query';
import { IntroductionsAndReferrals } from '@/features/operations/introductions';
import { InvitationsSetupsPasses } from '@/features/operations/lists';
import { pauseSummary } from '@/features/operations/logic';
import { MatchingRun } from '@/features/operations/matching';
import { Switches } from '@/features/operations/switches';

type Tab = 'switches' | 'matching' | 'introductions' | 'lists';

export default function Section() {
  return (
    <RequireSection href="/operations">
      <Operations />
    </RequireSection>
  );
}

function Operations() {
  const [tab, setTab] = useState<Tab>('switches');
  const pauses = useApi<PauseView[]>('/admin/pauses', { refetchInterval: 30_000 });
  const summary = pauseSummary(pauses.data);

  return (
    <Page
      title="Operations"
      sub="Keep things running smoothly."
      chips={
        <Chip tone={summary.tone} dot>
          {summary.label}
        </Chip>
      }
    >
      {tab === 'switches' && <Switches pauses={pauses.data} loading={pauses.isLoading} error={pauses.error} onRetry={() => void pauses.refetch()} />}
      {tab === 'matching' && <MatchingRun pauses={pauses.data} />}
      {tab === 'introductions' && <IntroductionsAndReferrals />}
      {tab === 'lists' && <InvitationsSetupsPasses />}

      <PillTabs
        label="Operations views"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'switches', label: 'Switches', icon: <ToggleRight className="size-4" />, count: pauses.data?.filter((p) => p.paused).length || undefined },
          { value: 'matching', label: 'Matching', icon: <Radio className="size-4" /> },
          { value: 'introductions', label: 'Introductions & referrals', icon: <GitBranch className="size-4" /> },
          { value: 'lists', label: 'Invitations, set-ups & passes', icon: <Mailbox className="size-4" /> },
        ]}
      />
    </Page>
  );
}
