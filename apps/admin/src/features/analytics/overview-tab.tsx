'use client';

import { ArrowUpRight, BarChart3, HeartHandshake, Layers, MailCheck, Minus, PieChart, TrendingDown, TrendingUp, UserPlus, UsersRound } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { AnalyticsReport, Breakdown, TrendBucket, TrendMetric, TrendRange } from '@alarina/shared';
import { Tile, TileHead, type TileTone } from '@/components/ui/tile';
import { Segmented, type TabOption } from '@/components/ui/tabs';
import { CountUp, Empty } from '@/components/ui/data';
import { StackedBars, type SeriesDef } from '@/components/ui/charts';
import { Stagger } from '@/motion/stagger';
import { cn } from '@/lib/cn';
import type { AnalyticsData } from './data';
import {
  breakdownRows,
  countState,
  deltaText,
  mergeTrends,
  summarise,
  TREND_LABELS,
  type Delta,
} from './logic';
import { MetricSheet } from './metric-sheet';
import { Bar, Dot, Footnote, Hidden, LoadError, SkeletonTile, Value } from './parts';

const TOP: { metric: TrendMetric; tone: TileTone; icon: ReactNode }[] = [
  { metric: 'signups', tone: 'sky', icon: <UserPlus className="size-[18px]" /> },
  { metric: 'invitations_accepted', tone: 'mint', icon: <MailCheck className="size-[18px]" /> },
  { metric: 'circle_joins', tone: 'sand', icon: <UsersRound className="size-[18px]" /> },
  { metric: 'matches', tone: 'coral', icon: <HeartHandshake className="size-[18px]" /> },
];

type ChartGroup = 'growth' | 'invitations' | 'trust';
const GROUPS: Record<ChartGroup, SeriesDef[]> = {
  growth: [
    { key: 'signups', label: 'Sign-ups', color: 'var(--hue-sky)' },
    { key: 'circle_joins', label: 'Circle joins', color: 'var(--hue-mint)' },
    { key: 'matches', label: 'Matches', color: 'var(--accent)' },
  ],
  invitations: [
    { key: 'invitations_sent', label: 'Sent', color: 'var(--hue-sand)' },
    { key: 'invitations_accepted', label: 'Accepted', color: 'var(--hue-mint)' },
  ],
  trust: [
    { key: 'verifications_completed', label: 'Verifications completed', color: 'var(--hue-sky)' },
    { key: 'reports_opened', label: 'Reports opened', color: 'var(--hue-coral)' },
  ],
};

export function OverviewTab({ data, range, bucket, onBucket }: { data: AnalyticsData; range: TrendRange; bucket: TrendBucket; onBucket: (b: TrendBucket) => void }) {
  const [metric, setMetric] = useState<TrendMetric | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      {data.canTrends && (
        <Stagger className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {TOP.map((t) => (
            <StatTile
              key={t.metric}
              data={data}
              {...t}
              onOpen={() => {
                setMetric(t.metric);
                setOpen(true);
              }}
            />
          ))}
        </Stagger>
      )}
      <Stagger className={cn('grid items-start gap-4', data.canReport && 'lg:grid-cols-3')}>
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          {data.canTrends && <ChartTile data={data} range={range} bucket={bucket} onBucket={onBucket} />}
          {data.canReport && <WhereTile data={data} />}
        </div>
        {data.canReport && <CountsTile data={data} />}
      </Stagger>
      <Footnote />
      <MetricSheet metric={metric} series={metric ? data.trends[metric].data : undefined} open={open} onOpenChange={setOpen} />
    </div>
  );
}

function DeltaLine({ delta }: { delta: Delta }) {
  const icon =
    delta.kind === 'change' ? (
      delta.ratio > 0 ? (
        <TrendingUp className="size-3.5" />
      ) : (
        <TrendingDown className="size-3.5" />
      )
    ) : delta.kind === 'new' ? (
      <TrendingUp className="size-3.5" />
    ) : (
      <Minus className="size-3.5" />
    );
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium opacity-80">
      {icon}
      {deltaText(delta)}
    </span>
  );
}

function StatTile({ data, metric, tone, icon, onOpen }: { data: AnalyticsData; metric: TrendMetric; tone: TileTone; icon: ReactNode; onOpen: () => void }) {
  const q = data.trends[metric];
  if (q.isLoading && !q.data) return <SkeletonTile />;
  const s = summarise(q.data);
  return (
    <Tile
      tone={tone}
      interactive={!q.error}
      role="button"
      tabIndex={0}
      aria-label={`${TREND_LABELS[metric]}: see more`}
      onClick={() => !q.error && onOpen()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !q.error && (e.preventDefault(), onOpen())}
      className="flex min-h-[156px] flex-col justify-between"
    >
      <div className="flex items-center gap-2 text-[13.5px] font-semibold">
        {icon}
        <span className="min-w-0 flex-1">{TREND_LABELS[metric]}</span>
        <ArrowUpRight className="size-4 shrink-0 opacity-60" />
      </div>
      {q.error ? (
        <div className="mt-3">
          <LoadError error={q.error} onRetry={() => void q.refetch()} />
        </div>
      ) : (
        <div className="mt-3">
          <div className="flex items-end gap-2">
            {s && s.total == null && s.hidden > 0 ? (
              <Hidden className="mb-2" />
            ) : (
              <CountUp value={s?.total ?? null} className="font-display text-[40px] font-bold leading-none tracking-tight" />
            )}
            {s && s.total != null && s.hidden > 0 && (
              <span className="mb-1 text-[11.5px] font-semibold opacity-70" title="Hidden buckets are left out of this total">
                + {s.hidden} hidden
              </span>
            )}
          </div>
          {s && <div className="mt-2">{<DeltaLine delta={s.delta} />}</div>}
        </div>
      )}
    </Tile>
  );
}

function ChartTile({ data, range, bucket, onBucket }: { data: AnalyticsData; range: TrendRange; bucket: TrendBucket; onBucket: (b: TrendBucket) => void }) {
  const [group, setGroup] = useState<ChartGroup>('growth');
  const series = GROUPS[group];
  const qs = series.map((s) => ({ key: s.key, q: data.trends[s.key as TrendMetric] }));
  const loading = qs.some((x) => x.q.isLoading && !x.q.data);
  const error = qs.find((x) => x.q.error)?.q.error;
  const rows = mergeTrends(qs.map((x) => ({ key: x.key, data: x.q.data })));
  const quiet = !loading && qs.every((x) => x.q.data?.status === 'NO_DATA');
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;

  if (loading && !rows.length) return <SkeletonTile tall className="h-full" />;
  return (
    <Tile className="h-full">
      <TileHead
        title={
          <span className="inline-flex items-center gap-2">
            <BarChart3 className="size-[18px]" />
            Over time
          </span>
        }
        sub={`Last ${days} days, ${bucket === 'day' ? 'by day' : 'by week'}`}
        right={
          <Segmented
            label="Bucket size"
            size="sm"
            value={bucket}
            onChange={onBucket}
            options={[
              { value: 'day', label: 'Day' },
              { value: 'week', label: 'Week' },
            ]}
          />
        }
      />
      <Segmented
        label="Chart"
        size="sm"
        className="mb-3"
        value={group}
        onChange={setGroup}
        options={[
          { value: 'growth', label: 'Growth' },
          { value: 'invitations', label: 'Invitations' },
          { value: 'trust', label: 'Trust & safety' },
        ]}
      />
      {error ? (
        <LoadError error={error} onRetry={() => qs.forEach((x) => void x.q.refetch())} />
      ) : quiet ? (
        <Empty title="This chart fills in as the pilot grows">Each bar appears as activity comes in.</Empty>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-x-6 gap-y-2">
            {series.map((s) => {
              const sum = summarise(data.trends[s.key as TrendMetric].data);
              return (
                <span key={s.key} className="flex items-center gap-2">
                  <Dot color={s.color}>{s.label}</Dot>
                  <CountUp value={sum?.total ?? null} className="text-[15px] font-bold" />
                </span>
              );
            })}
          </div>
          <StackedBars key={`${group}-${bucket}-${range}`} data={rows} xKey="label" series={series} height={260} />
        </>
      )}
    </Tile>
  );
}

type Where = 'age' | 'area' | 'intention' | 'reports' | 'feedback';

function WhereTile({ data }: { data: AnalyticsData }) {
  const [view, setView] = useState<Where>('age');
  const r = data.report.data;
  const options: TabOption<Where>[] = [
    { value: 'age', label: 'Age' },
    { value: 'area', label: 'Area' },
    { value: 'intention', label: 'Intention' },
    { value: 'reports', label: 'Reports' },
    { value: 'feedback', label: 'Feedback' },
  ];
  return (
    <Tile className="h-full">
      <TileHead
        title={
          <span className="inline-flex items-center gap-2">
            <PieChart className="size-[18px]" />
            Breakdown
          </span>
        }
      />
      <Segmented label="Breakdown" size="sm" className="mb-4 flex-wrap" value={view} onChange={setView} options={options} />
      {data.report.error ? (
        <LoadError error={data.report.error} onRetry={() => void data.report.refetch()} />
      ) : !r ? (
        <SkeletonTile />
      ) : (
        <BreakdownBars
          key={view}
          breakdown={
            view === 'age'
              ? r.participation.byAgeBand
              : view === 'area'
                ? r.participation.byState
                : view === 'intention'
                  ? r.participation.byIntention
                  : view === 'reports'
                    ? r.safety.reportsByCategory
                    : r.safety.feedbackByRating
          }
          dropZeros={view === 'area' || view === 'reports'}
          color={view === 'reports' ? 'var(--hue-coral)' : view === 'feedback' ? 'var(--hue-sand)' : 'var(--hue-mint)'}
        />
      )}
    </Tile>
  );
}

function BreakdownBars({ breakdown, dropZeros, color }: { breakdown: Breakdown; dropZeros?: boolean; color: string }) {
  const { rows, zeros } = breakdownRows(breakdown, { dropZeros });
  if (!rows.length) {
    return <Empty title="This fills in as the pilot grows">Groups appear here as numbers come in.</Empty>;
  }
  return (
    <div className="flex flex-col gap-3">
      {rows.map((row, i) => (
        <div key={row.key} className="grid grid-cols-[92px_1fr_auto] items-center gap-2 sm:grid-cols-[150px_1fr_auto] sm:gap-3 text-[13px]">
          <span className="truncate text-fg-soft" title={row.label}>
            {row.label}
          </span>
          <Bar share={row.share} hidden={row.count == null} color={color} delay={i * 0.05} label={row.label} />
          <span className="min-w-[64px] text-right font-semibold tabular-nums">{row.count == null ? <Hidden /> : <CountUp value={row.count} />}</span>
        </div>
      ))}
      {zeros > 0 && <p className="text-[11.5px] text-fg-faint">{zeros} more at zero, not shown.</p>}
    </div>
  );
}

function CountsTile({ data }: { data: AnalyticsData }) {
  const r: AnalyticsReport | undefined = data.report.data;
  if (!r) return data.report.error ? null : <SkeletonTile tall className="h-full" />;
  const ttf = r.introductions.timeToFirstIntroduction;
  const items = [
    { label: 'Active, eligible now', m: r.participation.activeEligibleParticipants },
    { label: 'Matchmakers recruited', m: r.acquisition.matchmakersRecruited },
    { label: 'Nominations', m: r.acquisition.nominations },
    { label: 'Network referrals', m: r.acquisition.networkReferrals },
    { label: 'Verifications started', m: r.trust.verificationsStarted },
    { label: 'Recommendations', m: r.trust.recommendationsSubmitted },
    { label: 'Conversations opened', m: r.introductions.conversationsOpened },
    { label: 'Reports', m: r.safety.reports },
    { label: 'Safety actions', m: r.safety.safetyActions },
    { label: 'Feedback ratings', m: r.safety.userFeedback },
  ];
  return (
    <Tile>
      <TileHead
        title={
          <span className="inline-flex items-center gap-2">
            <Layers className="size-[18px]" />
            Pilot counts
          </span>
        }
      />
      <dl className="flex flex-col divide-y divide-edge text-[13px]">
        {items.map((it) => {
          const c = countState(it.m);
          return (
            <div key={it.label} className="flex items-center justify-between gap-3 py-2">
              <dt className="text-fg-soft">{it.label}</dt>
              <dd className="font-semibold tabular-nums">
                <Value state={c.state} value={c.value} />
              </dd>
            </div>
          );
        })}
        <div className="flex items-center justify-between gap-3 py-2">
          <dt className="text-fg-soft">Days to first introduction</dt>
          <dd className="font-semibold tabular-nums">
            {ttf.status === 'OK' && ttf.medianDays != null ? (
              <span title={`Median of ${ttf.sample}`}>{ttf.medianDays}</span>
            ) : (
              '—'
            )}
          </dd>
        </div>
      </dl>
    </Tile>
  );
}
