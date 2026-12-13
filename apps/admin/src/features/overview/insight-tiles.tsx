'use client';

import { BarChart3, CalendarClock, EyeOff, LineChart, Target } from 'lucide-react';
import Link from 'next/link';
import { keepPreviousData } from '@tanstack/react-query';
import { useState } from 'react';
import type { ActivityHeatmap, ActivityMetric, AnalyticsReport, RateMetric, TrendSeries } from '@alarina/shared';
import { Tile, TileHead } from '@/components/ui/tile';
import { Button, Chip } from '@/components/ui/controls';
import { Segmented } from '@/components/ui/tabs';
import { CountUp, Empty, Ring, Stat } from '@/components/ui/data';
import { Heatmap, StackedBars, type SeriesDef } from '@/components/ui/charts';
import { useApi } from '@/lib/query';
import { day } from '@/lib/format';
import { MorphTile, SkeletonTile, TileError } from './parts';
import { countValue, hypothesisLabel, mergeTrends, rateValue, visibleTotal } from './logic';

// Aggregates change slowly; refresh every 5 minutes (only while the tab is visible).
const REFRESH = { refetchInterval: 300_000 } as const;
/** Keeps the last chart on screen while another range or metric loads. */
const SMOOTH = { ...REFRESH, placeholderData: keepPreviousData } as const;

type GrowthRange = '30d' | '90d';
const GROWTH: SeriesDef[] = [
  { key: 'signups', label: 'Sign-ups', color: 'var(--hue-sky)' },
  { key: 'circle_joins', label: 'Circle joins', color: 'var(--hue-mint)' },
  { key: 'matches', label: 'Matches', color: 'var(--accent)' },
];

const trendPath = (metric: string, range: GrowthRange) =>
  `/admin/analytics/trends?metric=${metric}&range=${range}&bucket=${range === '30d' ? 'day' : 'week'}`;

/** Sign-ups, circle joins and matches over time, stacked. Small buckets stay hidden. */
export function GrowthTile() {
  const [range, setRange] = useState<GrowthRange>('30d');
  const signups = useApi<TrendSeries>(trendPath('signups', range), SMOOTH);
  const joins = useApi<TrendSeries>(trendPath('circle_joins', range), SMOOTH);
  const matches = useApi<TrendSeries>(trendPath('matches', range), SMOOTH);
  const qs = [
    { key: 'signups', q: signups },
    { key: 'circle_joins', q: joins },
    { key: 'matches', q: matches },
  ];
  const loading = qs.some((x) => x.q.isLoading);
  const error = qs.find((x) => x.q.error)?.q.error;
  const rows = mergeTrends(qs.map((x) => ({ key: x.key, data: x.q.data })));
  const anyHidden = qs.some((x) => x.q.data?.points.some((p) => p.suppressed));
  const allQuiet = !loading && qs.every((x) => x.q.data?.status === 'NO_DATA');

  if (loading && !rows.length) return <SkeletonTile tall className="h-full" />;
  return (
    <Tile className="h-full">
      <TileHead
        title={
          <span className="inline-flex items-center gap-2">
            <BarChart3 className="size-[18px]" />
            Growth
          </span>
        }
        sub={range === '30d' ? 'Last 30 days, by day' : 'Last 90 days, by week'}
        right={
          <Segmented
            label="Growth range"
            size="sm"
            value={range}
            onChange={setRange}
            options={[
              { value: '30d', label: '30 days' },
              { value: '90d', label: '90 days' },
            ]}
          />
        }
      />
      {error ? (
        <TileError error={error} onRetry={() => qs.forEach((x) => void x.q.refetch())} />
      ) : allQuiet ? (
        <Empty title="Growth will show here">As people join, match and fill circles, the bars fill in.</Empty>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-x-6 gap-y-2">
            {GROWTH.map((s) => (
              <div key={s.key} className="flex items-center gap-2">
                <span className="size-2.5 rounded-full" style={{ background: s.color }} />
                <span className="text-[12.5px] text-fg-soft">{s.label}</span>
                <CountUp value={visibleTotal(rows, s.key)} className="text-[15px] font-bold" />
              </div>
            ))}
          </div>
          <StackedBars data={rows} xKey="label" series={GROWTH} height={232} />
          {anyHidden && (
            <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-fg-faint">
              <EyeOff className="size-3.5" />
              Small numbers are hidden so nobody can be singled out.
            </p>
          )}
        </>
      )}
    </Tile>
  );
}

/** Week × hour (Lagos time): when people sign up, or when reports come in. */
export function RhythmTile() {
  const [metric, setMetric] = useState<ActivityMetric>('signups');
  const q = useApi<ActivityHeatmap>(`/admin/analytics/activity?metric=${metric}&range=30d`, SMOOTH);
  if (q.isLoading && !q.data) return <SkeletonTile tall className="h-full" />;
  return (
    <Tile className="h-full">
      <TileHead
        title={
          <span className="inline-flex items-center gap-2">
            <CalendarClock className="size-[18px]" />
            Weekly rhythm
          </span>
        }
        sub="Last 30 days, by hour in Lagos"
        right={
          <Segmented
            label="Rhythm metric"
            size="sm"
            value={metric}
            onChange={setMetric}
            options={[
              { value: 'signups', label: 'Sign-ups' },
              { value: 'reports', label: 'Reports' },
            ]}
          />
        }
      />
      {q.error ? (
        <TileError error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data || q.data.status === 'NO_DATA' ? (
        <Empty title="The rhythm builds over time">Each hour fills in as activity grows.</Empty>
      ) : (
        <>
          <Heatmap
            key={metric}
            grid={q.data.cells}
            label={`${metric === 'signups' ? 'Sign-ups' : 'Reports'} by weekday and hour, Lagos time`}
            color={metric === 'signups' ? 'var(--hue-sky)' : 'var(--hue-coral)'}
          />
          {q.data.suppressed && (
            <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-fg-faint">
              <EyeOff className="size-3.5" />
              Hatched hours have too few to show safely.
            </p>
          )}
        </>
      )}
    </Tile>
  );
}

function RateRing({ title, m, color, size = 108 }: { title: string; m: RateMetric | undefined; color: string; size?: number }) {
  const r = rateValue(m);
  const goal = hypothesisLabel(m?.hypothesis);
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <Ring value={r ?? 0} size={size} stroke={10} color={color} label={r == null ? '—' : `${Math.round(r * 100)}%`} sub={goal ? `aim ${goal}` : undefined} />
      <div className="text-[12.5px] font-medium leading-tight text-fg-soft">{title}</div>
    </div>
  );
}

/** Pilot headline rates as rings; opens into the wider picture. Aggregates only. */
export function PilotTile({ report, canOpenAnalytics }: { report: AnalyticsReport; canOpenAnalytics: boolean }) {
  const t = report.introductions.timeToFirstIntroduction;
  return (
    <MorphTile
      id="pilot"
      title="Pilot health"
      description={`${day(report.window.from)} – ${day(report.window.to)} · small groups are hidden`}
      className="min-h-[248px]"
      footer={
        canOpenAnalytics ? (
          <Link href="/analytics">
            <Button variant="primary" size="sm" icon={<LineChart className="size-4" />}>
              Open analytics
            </Button>
          </Link>
        ) : undefined
      }
      panel={
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <RateRing title="Onboarding completion" m={report.participation.onboardingCompletionAfterAcceptance} color="var(--hue-mint)" size={96} />
            <RateRing title="Invitation acceptance" m={report.acquisition.invitationAcceptance} color="var(--hue-sky)" size={96} />
            <RateRing title="Mutual approval" m={report.introductions.mutualApprovalOverall} color="var(--accent)" size={96} />
            <RateRing title="Offered an introduction" m={report.introductions.participantsOffered} color="var(--hue-sand)" size={96} />
            <RateRing title="Verification completion" m={report.trust.verificationCompletion} color="var(--hue-mint)" size={96} />
            <RateRing title="Recommendations accepted" m={report.trust.recommendationAcceptance} color="var(--hue-sky)" size={96} />
            <RateRing title="Repeat matchmakers" m={report.acquisition.repeatMatchmakers} color="var(--accent)" size={96} />
            <RateRing title="Referrals accepted" m={report.acquisition.referralAcceptance} color="var(--hue-sand)" size={96} />
          </div>
          <div className="grid grid-cols-2 gap-4 border-t border-edge pt-5 sm:grid-cols-4">
            <Stat label="Active, eligible" value={countValue(report.participation.activeEligibleParticipants)} />
            <Stat label="Nominations" value={countValue(report.acquisition.nominations)} />
            <Stat label="Conversations opened" value={countValue(report.introductions.conversationsOpened)} />
            <Stat
              label="Days to first intro"
              value={t.status === 'OK' && t.medianDays != null ? Math.round(t.medianDays) : null}
              hint={t.status === 'OK' ? `median of ${t.sample}` : undefined}
            />
          </div>
          <p className="text-[12px] text-fg-faint">The aims are pilot hypotheses, not benchmarks. “—” means not measured yet, never zero.</p>
        </div>
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-[14px] font-semibold">
          <Target className="size-[18px]" />
          Pilot health
        </div>
        <Chip tone="neutral">
          Active, eligible <CountUp value={countValue(report.participation.activeEligibleParticipants)} className="ml-1 font-bold text-fg" />
        </Chip>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2">
        <RateRing title="Onboarding" m={report.participation.onboardingCompletionAfterAcceptance} color="var(--hue-mint)" />
        <RateRing title="Invites accepted" m={report.acquisition.invitationAcceptance} color="var(--hue-sky)" />
        <RateRing title="Mutual approval" m={report.introductions.mutualApprovalOverall} color="var(--accent)" />
      </div>
    </MorphTile>
  );
}

/** Loading/error wrapper for the analytics report. */
export function PilotSlot({ canOpenAnalytics }: { canOpenAnalytics: boolean }) {
  const q = useApi<AnalyticsReport>('/admin/analytics', REFRESH);
  if (q.isLoading) return <SkeletonTile className="h-full" />;
  if (q.error || !q.data) {
    return (
      <Tile className="h-full">
        <TileHead title="Pilot health" />
        <TileError error={q.error} onRetry={() => void q.refetch()} />
      </Tile>
    );
  }
  return <PilotTile report={q.data} canOpenAnalytics={canOpenAnalytics} />;
}
