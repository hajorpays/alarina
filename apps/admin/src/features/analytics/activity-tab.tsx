'use client';

import { CalendarClock, CalendarDays, Clock3, LineChart } from 'lucide-react';
import { motion } from 'motion/react';
import { TREND_METRICS, type ActivityMetric, type TrendBucket, type TrendMetric } from '@alarina/shared';
import { Tile, TileHead } from '@/components/ui/tile';
import { Chip } from '@/components/ui/controls';
import { Segmented } from '@/components/ui/tabs';
import { CountUp, Empty } from '@/components/ui/data';
import { AreaTrend, Heatmap } from '@/components/ui/charts';
import { Stagger } from '@/motion/stagger';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import type { AnalyticsData } from './data';
import { deltaText, heatmapSummary, hourLabel, mergeTrends, summarise, TREND_LABELS } from './logic';
import { Bar, Footnote, HATCH, Hidden, LoadError, RoleNote, SkeletonTile } from './parts';

const COLORS: Record<TrendMetric, string> = {
  signups: 'var(--hue-sky)',
  invitations_sent: 'var(--hue-sand)',
  invitations_accepted: 'var(--hue-mint)',
  circle_joins: 'var(--hue-mint)',
  matches: 'var(--accent)',
  reports_opened: 'var(--hue-coral)',
  verifications_completed: 'var(--hue-sky)',
};

export function ActivityTab({
  data,
  metric,
  onMetric,
  bucket,
}: {
  data: AnalyticsData;
  metric: ActivityMetric;
  onMetric: (m: ActivityMetric) => void;
  bucket: TrendBucket;
}) {
  if (!data.canTrends) {
    return (
      <Tile>
        <RoleNote>Activity is shared with analysts, operations admins and super admins.</RoleNote>
      </Tile>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <Rhythm data={data} metric={metric} onMetric={onMetric} />
      <div className="flex items-center gap-2 pt-2 text-[14px] font-semibold">
        <LineChart className="size-[18px]" />
        Every trend
        <span className="text-[12.5px] font-normal text-fg-soft">{bucket === 'day' ? 'by day' : 'by week'}</span>
      </div>
      <Stagger className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {TREND_METRICS.map((m) => (
          <MiniTrend key={m} data={data} metric={m} />
        ))}
      </Stagger>
      <Footnote>The rhythm uses Lagos time; trends use UTC days or weeks from Monday.</Footnote>
    </div>
  );
}

function Rhythm({ data, metric, onMetric }: { data: AnalyticsData; metric: ActivityMetric; onMetric: (m: ActivityMetric) => void }) {
  const q = data.activity;
  const color = metric === 'signups' ? 'var(--hue-sky)' : 'var(--hue-coral)';
  const label = metric === 'signups' ? 'Sign-ups' : 'Reports';
  const sum = q.data ? heatmapSummary(q.data.cells) : null;
  const maxDay = Math.max(0, ...(sum?.byWeekday.map((d) => d.total) ?? []));

  return (
    <Stagger className="grid gap-4 lg:grid-cols-3">
      <Tile className="lg:col-span-2">
        <TileHead
          title={
            <span className="inline-flex items-center gap-2">
              <CalendarClock className="size-[18px]" />
              Weekly rhythm
            </span>
          }
          sub="By weekday and hour, Lagos time"
          right={
            <Segmented
              label="Rhythm metric"
              size="sm"
              value={metric}
              onChange={onMetric}
              options={[
                { value: 'signups', label: 'Sign-ups' },
                { value: 'reports', label: 'Reports' },
              ]}
            />
          }
        />
        {q.isLoading && !q.data ? (
          <SkeletonTile tall />
        ) : q.error ? (
          <LoadError error={q.error} onRetry={() => void q.refetch()} />
        ) : !q.data || q.data.status === 'NO_DATA' ? (
          <Empty title="The rhythm builds over time">Each hour fills in as activity grows.</Empty>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap gap-2">
              {sum?.peak && (
                <Chip tone="accent">
                  Busiest: {sum.peak.day} {hourLabel(sum.peak.hour)}
                </Chip>
              )}
              <Chip tone="neutral">
                {label} shown <CountUp value={sum?.visibleTotal ?? null} className="ml-1 font-bold text-fg" />
              </Chip>
              {sum && sum.hiddenCells > 0 && (
                <Chip tone="neutral">
                  {sum.hiddenCells} hidden {sum.hiddenCells === 1 ? 'hour' : 'hours'}
                </Chip>
              )}
            </div>
            <Heatmap key={`${metric}-${q.data.range}`} grid={q.data.cells} label={`${label} by weekday and hour, Lagos time`} color={color} />
            {sum && <HourStrip hours={sum.byHour} color={color} />}
            {q.data.suppressed && <p className="mt-3 text-[11.5px] text-fg-faint">Hatched hours have too few to show safely.</p>}
          </>
        )}
      </Tile>

      <Tile>
        <TileHead
          title={
            <span className="inline-flex items-center gap-2">
              <CalendarDays className="size-[18px]" />
              By weekday
            </span>
          }
          sub={`${label}, Lagos time`}
        />
        {!sum || q.data?.status === 'NO_DATA' ? (
          <p className="text-[13px] text-fg-soft">Fills in with the rhythm.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {sum.byWeekday.map((d, i) => (
              <div key={d.day} className="grid grid-cols-[36px_1fr_auto] items-center gap-3 text-[13px]">
                <span className="text-fg-soft">{d.day}</span>
                <Bar share={maxDay ? d.total / maxDay : 0} color={color} delay={i * 0.05} label={`${d.day}: ${d.total}`} />
                <span className="min-w-[56px] text-right font-semibold tabular-nums">
                  {d.total === 0 && d.partial ? <Hidden /> : <CountUp value={d.total} />}
                  {d.partial && d.total > 0 && <span className="ml-1 text-[10.5px] font-medium text-fg-faint">+ hidden</span>}
                </span>
              </div>
            ))}
            <p className="mt-1 flex items-center gap-1.5 text-[11.5px] text-fg-faint">
              <Clock3 className="size-3.5" />
              Totals leave hidden hours out.
            </p>
          </div>
        )}
      </Tile>
    </Stagger>
  );
}

/** Totals by hour of day as small columns under the grid. Hours with hidden cells get hatching. */
function HourStrip({ hours, color }: { hours: { hour: number; total: number; partial: boolean }[]; color: string }) {
  const calm = useCalm();
  const max = Math.max(1, ...hours.map((h) => h.total));
  return (
    <div className="mt-4 grid grid-cols-[auto_repeat(24,minmax(0,1fr))] items-end gap-[3px]" aria-label="Totals by hour of day" role="img">
      <span className="pr-2 text-[10px] text-fg-faint">All</span>
      {hours.map((h) => (
        <div key={h.hour} className="flex h-12 items-end" title={`${hourLabel(h.hour)}: ${h.total}${h.partial ? ' + hidden' : ''}`}>
          <motion.div
            className={cn('w-full rounded-[3px]', h.partial && h.total === 0 && HATCH)}
            style={h.partial && h.total === 0 ? { height: '100%' } : { background: color, opacity: 0.85 }}
            initial={calm ? false : { height: 0 }}
            animate={{ height: h.partial && h.total === 0 ? '100%' : `${Math.max(4, (h.total / max) * 100)}%` }}
            transition={calm ? { duration: 0 } : { duration: 0.7, delay: h.hour * 0.015, ease: [0.2, 0.8, 0.2, 1] }}
          />
        </div>
      ))}
    </div>
  );
}

function MiniTrend({ data, metric }: { data: AnalyticsData; metric: TrendMetric }) {
  const q = data.trends[metric];
  if (q.isLoading && !q.data) return <SkeletonTile />;
  const s = summarise(q.data);
  const rows = mergeTrends([{ key: metric, data: q.data }]);
  return (
    <Tile>
      <TileHead
        title={TREND_LABELS[metric]}
        sub={s ? deltaText(s.delta) : undefined}
        right={
          <span className="text-right">
            {s && s.total == null && s.hidden > 0 ? <Hidden /> : <CountUp value={s?.total ?? null} className="font-display text-[22px] font-bold" />}
            {s && s.total != null && s.hidden > 0 && <span className="block text-[10.5px] text-fg-faint">+ {s.hidden} hidden</span>}
          </span>
        }
      />
      {q.error ? (
        <LoadError error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data?.status === 'NO_DATA' ? (
        <p className="py-8 text-center text-[12.5px] text-fg-soft">Fills in as this starts happening.</p>
      ) : (
        <AreaTrend key={`${q.data?.range}-${q.data?.bucket}`} data={rows} xKey="label" series={[{ key: metric, label: TREND_LABELS[metric], color: COLORS[metric] }]} height={120} />
      )}
    </Tile>
  );
}
