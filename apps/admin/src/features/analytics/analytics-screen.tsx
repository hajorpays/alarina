'use client';

import { Activity, Download, EyeOff, Filter, LayoutGrid } from 'lucide-react';
import { useState } from 'react';
import type { ActivityMetric, TrendBucket, TrendRange } from '@alarina/shared';
import { Page } from '@/components/shell/page';
import { Chip } from '@/components/ui/controls';
import { PillTabs, Segmented } from '@/components/ui/tabs';
import { day } from '@/lib/format';
import { useStaff } from '@/lib/session';
import { ActivityTab } from './activity-tab';
import { useAnalyticsData } from './data';
import { ExportTab } from './export-tab';
import { FunnelTab } from './funnel-tab';
import { reportWindow } from './logic';
import { OverviewTab } from './overview-tab';

type Tab = 'overview' | 'funnel' | 'activity' | 'export';

/** Bucket that suits a range: days for a week or month, weeks for a quarter. */
const defaultBucket = (r: TrendRange): TrendBucket => (r === '90d' ? 'week' : 'day');

export function AnalyticsScreen() {
  const { has } = useStaff();
  // Same roles as the API: the pilot report is ANALYST/SUPER_ADMIN; trends add OPERATIONS_ADMIN.
  const canReport = has('ANALYST', 'SUPER_ADMIN');
  const canTrends = has('ANALYST', 'SUPER_ADMIN', 'OPERATIONS_ADMIN');

  const [tab, setTab] = useState<Tab>('overview');
  const [range, setRange] = useState<TrendRange>('30d');
  const [bucket, setBucket] = useState<TrendBucket>('day');
  const [activityMetric, setActivityMetric] = useState<ActivityMetric>('signups');
  const [activitySeen, setActivitySeen] = useState(false);
  // Fixed for the visit, so the report path (and its cache key) stays stable between renders.
  const [today] = useState(() => new Date());

  const data = useAnalyticsData({ canReport, canTrends, range, bucket, activityMetric, loadActivity: activitySeen, today });
  const w = reportWindow(range, today);

  const changeTab = (t: Tab) => {
    if (t === 'activity') setActivitySeen(true);
    setTab(t);
  };
  const changeRange = (r: TrendRange) => {
    setRange(r);
    setBucket(defaultBucket(r));
  };

  return (
    <Page
      title="Analytics"
      sub="How the pilot is growing. Small groups stay hidden."
      chips={
        <>
          <Chip tone="neutral">
            {day(`${w.from}T12:00:00Z`)} – {day(`${w.to}T12:00:00Z`)}
          </Chip>
          <Chip tone="accent">
            <EyeOff className="size-3" />
            Small numbers hidden
          </Chip>
        </>
      }
      actions={
        <Segmented
          label="Window"
          value={range}
          onChange={changeRange}
          options={[
            { value: '7d', label: '7 days' },
            { value: '30d', label: '30 days' },
            { value: '90d', label: '90 days' },
          ]}
        />
      }
    >
      {tab === 'overview' && <OverviewTab data={data} range={range} bucket={bucket} onBucket={setBucket} />}
      {tab === 'funnel' && <FunnelTab data={data} />}
      {tab === 'activity' && <ActivityTab data={data} metric={activityMetric} onMetric={setActivityMetric} bucket={bucket} />}
      {tab === 'export' && <ExportTab data={data} />}

      <PillTabs<Tab>
        label="Analytics views"
        value={tab}
        onChange={changeTab}
        options={[
          { value: 'overview', label: 'Overview', icon: <LayoutGrid className="size-4" /> },
          { value: 'funnel', label: 'Funnel', icon: <Filter className="size-4" /> },
          { value: 'activity', label: 'Activity', icon: <Activity className="size-4" /> },
          { value: 'export', label: 'Export', icon: <Download className="size-4" /> },
        ]}
      />
    </Page>
  );
}
