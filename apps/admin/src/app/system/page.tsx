'use client';

import type { PostHogView, SentryView, SystemView } from '@alarina/shared';
import { Page, RequireSection } from '@/components/shell/page';
import { Chip } from '@/components/ui/controls';
import { ErrorNote, Skeleton } from '@/components/ui/data';
import { ago, day } from '@/lib/format';
import { useApi } from '@/lib/query';
import { overall } from '@/features/system/logic';
import { ComponentTile, FailuresTile, IncidentsTile, PostHogTile, ProvidersTile, QueuesTile, SentryTile } from '@/features/system/parts';

export default function Section() {
  return (
    <RequireSection href="/system">
      <System />
    </RequireSection>
  );
}

function System() {
  const view = useApi<SystemView>('/admin/system', { refetchInterval: 30_000 });
  const sentry = useApi<SentryView>('/admin/system/sentry', { refetchInterval: 60_000 });
  const posthog = useApi<PostHogView>('/admin/system/posthog', { refetchInterval: 5 * 60_000 });
  const status = overall(view.data);
  const labels = Object.fromEntries((view.data?.components ?? []).map((c) => [c.key, c.label]));

  return (
    <Page
      title="System"
      sub={view.data?.trackedSince ? `Uptime, failures and crash reports · watched since ${day(view.data.trackedSince)}` : 'Uptime, failures and crash reports.'}
      chips={
        <>
          <Chip tone={status.tone} dot>
            {status.label}
          </Chip>
          {view.data && <Chip>Checked {ago(view.data.checkedAt)}</Chip>}
        </>
      }
    >
      {view.error ? (
        <ErrorNote error={view.error} onRetry={() => void view.refetch()} />
      ) : !view.data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-[150px] rounded-tile" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {view.data.components.map((c) => (
              <ComponentTile key={c.key} c={c} />
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <FailuresTile failures={view.data.failures} />
            </div>
            <IncidentsTile incidents={view.data.incidents} labels={labels} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            <SentryTile data={sentry.data} error={sentry.error} loading={sentry.isLoading} onRetry={() => void sentry.refetch()} />
            <div className="flex flex-col gap-4">
              <QueuesTile q={view.data.queues} />
              <PostHogTile data={posthog.data} error={posthog.error} loading={posthog.isLoading} onRetry={() => void posthog.refetch()} />
            </div>
            <ProvidersTile providers={view.data.providers} />
          </div>
        </>
      )}
    </Page>
  );
}
