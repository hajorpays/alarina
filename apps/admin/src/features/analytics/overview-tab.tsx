'use client';

import { BarChart3, Gauge, HeartHandshake, Layers, MailCheck, Minus, PieChart, TrendingDown, TrendingUp, UserPlus, UsersRound } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { AnalyticsReport, Breakdown, TrendBucket, TrendMetric, TrendRange } from '@alarina/shared';
import { Tile, TileHead, type TileTone } from '@/components/ui/tile';
import { Chip } from '@/components/ui/controls';
import { Segmented, type TabOption } from '@/components/ui/tabs';
import { CountUp, Empty, Ring } from '@/components/ui/data';
import { StackedBars, type SeriesDef } from '@/components/ui/charts';
import { Stagger } from '@/motion/stagger';
import type { AnalyticsData } from './data';
import {
  breakdownRows,
  compareToHypothesis,
  countState,
  deltaText,
  hypothesisLabel,
  mergeTrends,
  pct,
  rateValue,
  summarise,
  TREND_LABELS,
  type Delta,
} from './logic';
import { Bar, Dot, Footnote, Hidden, LoadError, RoleNote, SkeletonTile, Value } from './parts';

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
  return (
    <div className="flex flex-col gap-4">
      {data.canTrends ? (
        <Stagger className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {TOP.map((t) => (
            <StatTile key={t.metric} data={data} {...t} />
          ))}
        </Stagger>
      ) : (
        <Tile>
          <RoleNote>Trends are shared with analysts, operations admins and super admins.</RoleNote>
        </Tile>
      )}
      <Stagger className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">{data.canTrends && <ChartTile data={data} range={range} bucket={bucket} onBucket={onBucket} />}</div>
        <RatesTile data={data} />
      </Stagger>
      <Stagger className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <WhereTile data={data} />
        </div>
        <CountsTile data={data} />
      </Stagger>
      <Footnote>Trends are UTC days or weeks from Monday.</Footnote>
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

function StatTile({ data, metric, tone, icon }: { data: AnalyticsData; metric: TrendMetric; tone: TileTone; icon: ReactNode }) {
  const q = data.trends[metric];
  if (q.isLoading && !q.data) return <SkeletonTile />;
  const s = summarise(q.data);
  return (
    <Tile tone={tone} className="flex min-h-[156px] flex-col justify-between">
      <div className="flex items-center gap-2 text-[13.5px] font-semibold">
        {icon}
        {TREND_LABELS[metric]}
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
  const anyHidden = qs.some((x) => x.q.data?.points.some((p) => p.suppressed));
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
          <p className="mt-2 text-[11.5px] text-fg-faint">
            {anyHidden ? 'Gaps are hidden small numbers or days before we had data, never zero.' : 'Gaps are days before we had data, never zero.'}
          </p>
        </>
      )}
    </Tile>
  );
}

function RatesTile({ data }: { data: AnalyticsData }) {
  if (!data.canReport) {
    return (
      <Tile className="h-full">
        <TileHead title="Pilot rates" />
        <RoleNote>Pilot rates are shared with analysts and super admins.</RoleNote>
      </Tile>
    );
  }
  const q = data.report;
  if (q.isLoading && !q.data) return <SkeletonTile tall className="h-full" />;
  if (q.error || !q.data) {
    return (
      <Tile className="h-full">
        <TileHead title="Pilot rates" />
        <LoadError error={q.error} onRetry={() => void q.refetch()} />
      </Tile>
    );
  }
  const r = q.data;
  const main = r.introductions.mutualApprovalOverall;
  const v = rateValue(main);
  const goal = hypothesisLabel(main.hypothesis);
  const lines = [
    { label: 'Invitations accepted', m: r.acquisition.invitationAcceptance },
    { label: 'Onboarding finished', m: r.participation.onboardingCompletionAfterAcceptance },
    { label: 'Offered an introduction', m: r.introductions.participantsOffered },
  ];
  return (
    <Tile className="flex h-full flex-col">
      <TileHead
        title={
          <span className="inline-flex items-center gap-2">
            <Gauge className="size-[18px]" />
            Both said yes
          </span>
        }
        sub="Introductions decided in the window"
      />
      <div className="grid place-items-center py-2">
        <Ring value={v ?? 0} size={152} stroke={13} label={pct(v)} sub={goal ? `hypothesis ${goal}` : undefined} />
        <p className="mt-2 text-[12px] text-fg-soft">
          {main.status === 'OK' ? `${main.numerator} of ${main.denominator} decided` : 'Waiting for the first decisions'}
        </p>
      </div>
      <div className="mt-auto flex flex-col gap-2.5 border-t border-edge pt-3">
        {lines.map((l) => {
          const rv = rateValue(l.m);
          const cmp = compareToHypothesis(rv, l.m.hypothesis);
          return (
            <div key={l.label} className="flex items-center justify-between gap-2 text-[12.5px]">
              <span className="text-fg-soft">{l.label}</span>
              <span className="flex items-center gap-2">
                <span className="font-semibold tabular-nums">{pct(rv)}</span>
                {cmp && (
                  <Chip tone={cmp === 'below' ? 'warn' : 'ok'} className="!h-5 !px-2 !text-[10.5px]">
                    {hypothesisLabel(l.m.hypothesis)}
                  </Chip>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </Tile>
  );
}

type Where = 'activity' | 'age' | 'area' | 'intention' | 'reports' | 'feedback';

function WhereTile({ data }: { data: AnalyticsData }) {
  const [view, setView] = useState<Where>(data.canTrends ? 'activity' : 'age');
  const r = data.report.data;
  const options: TabOption<Where>[] = [
    ...(data.canTrends ? [{ value: 'activity' as const, label: 'Activity' }] : []),
    ...(data.canReport
      ? [
          { value: 'age' as const, label: 'Age' },
          { value: 'area' as const, label: 'Area' },
          { value: 'intention' as const, label: 'Intention' },
          { value: 'reports' as const, label: 'Reports' },
          { value: 'feedback' as const, label: 'Feedback' },
        ]
      : []),
  ];
  const sub: Record<Where, string> = {
    activity: 'Everything counted in the window, by kind',
    age: 'Active, eligible people by age band',
    area: 'Active, eligible people by state',
    intention: 'Active, eligible people by intention',
    reports: 'Reports in the window, by category',
    feedback: 'Ratings in the window, 1 to 5',
  };
  if (!options.length) return null;
  return (
    <Tile className="h-full">
      <TileHead
        title={
          <span className="inline-flex items-center gap-2">
            <PieChart className="size-[18px]" />
            Where it went
          </span>
        }
        sub={sub[view]}
      />
      {options.length > 1 && <Segmented label="Breakdown" size="sm" className="mb-4 flex-wrap" value={view} onChange={setView} options={options} />}
      {view === 'activity' ? (
        <ActivityBreakdown data={data} />
      ) : data.report.error ? (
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

function ActivityBreakdown({ data }: { data: AnalyticsData }) {
  const rows = (Object.keys(TREND_LABELS) as TrendMetric[]).map((m) => ({ m, s: summarise(data.trends[m].data), q: data.trends[m] }));
  const max = Math.max(0, ...rows.map((x) => x.s?.total ?? 0));
  return (
    <div className="flex flex-col gap-3">
      {rows.map(({ m, s, q }, i) => (
        <div key={m} className="grid grid-cols-[92px_1fr_auto] items-center gap-2 sm:grid-cols-[150px_1fr_auto] sm:gap-3 text-[13px]">
          <span className="truncate text-fg-soft">{TREND_LABELS[m]}</span>
          <Bar share={s?.total != null && max ? s.total / max : 0} hidden={s != null && s.total == null && s.hidden > 0} delay={i * 0.06} label={TREND_LABELS[m]} />
          <span className="min-w-[64px] text-right font-semibold tabular-nums">
            {q.isLoading && !q.data ? '…' : s && s.total == null && s.hidden > 0 ? <Hidden /> : <CountUp value={s?.total ?? null} />}
            {s && s.total != null && s.hidden > 0 && <span className="ml-1 text-[10.5px] font-medium text-fg-faint">+ hidden</span>}
          </span>
        </div>
      ))}
    </div>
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
  if (!data.canReport) {
    return (
      <Tile className="h-full">
        <TileHead title="Pilot counts" />
        <RoleNote>The pilot report is shared with analysts and super admins.</RoleNote>
      </Tile>
    );
  }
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
    { label: 'Marketing spend', m: r.acquisition.marketingSpend },
    { label: 'Acquisition cost', m: r.acquisition.acquisitionCost },
  ];
  return (
    <Tile className="h-full">
      <TileHead
        title={
          <span className="inline-flex items-center gap-2">
            <Layers className="size-[18px]" />
            Pilot counts
          </span>
        }
        sub="In the window"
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
