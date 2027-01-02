'use client';

import type { AdminMemberListRow, TrendMetric, TrendSeries } from '@alarina/shared';
import { Button } from '@/components/ui/controls';
import { CountUp, Empty, ErrorNote, Skeleton } from '@/components/ui/data';
import { Sheet } from '@/components/ui/sheet';
import { dayTime } from '@/lib/format';
import { useStaff } from '@/lib/session';
import { PersonRow } from '../members/person-row';
import { useQuietPages } from '../members/quiet';
import { bucketLabel, pointState, summarise, TREND_LABELS } from './logic';
import { Bar, Hidden } from './parts';

/**
 * What's behind a number: the people who signed up, for super admins (who can open every account;
 * each page is audited), or the days it happened on for everything else. Who matched and who
 * accepted an invitation are never listed here.
 */
export function MetricSheet({ metric, series, open, onOpenChange }: { metric: TrendMetric | null; series: TrendSeries | undefined; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { has } = useStaff();
  const s = summarise(series);
  const people = metric === 'signups' && has('SUPER_ADMIN');
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={metric ? TREND_LABELS[metric] : ''}>
      {metric && series ? (
        <>
          <div className="mb-5 flex items-end gap-3">
            {s && s.total == null && s.hidden > 0 ? <Hidden /> : <CountUp value={s?.total ?? 0} className="font-display text-[56px] font-bold leading-none tracking-tight" />}
            <span className="pb-1.5 text-[13.5px] text-fg-soft">since {bucketLabel(series.from.slice(0, 10))}</span>
          </div>
          {people ? <SignUps from={series.from} /> : <Days series={series} />}
        </>
      ) : null}
    </Sheet>
  );
}

function SignUps({ from }: { from: string }) {
  const q = useQuietPages<AdminMemberListRow>(`/admin/users/list?signedUpFrom=${encodeURIComponent(from)}`);
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  if (q.isPending) return <div className="grid gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[52px] rounded-ctl" />)}</div>;
  if (q.error) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />;
  if (!rows.length) return <Empty title="New sign-ups land here">You’ll see each person as they join.</Empty>;
  return (
    <>
      {rows.map((m) => (
        <PersonRow key={m.id} id={m.id} name={m.firstName} sub={m.email} right={dayTime(m.createdAt)} />
      ))}
      {q.hasNextPage ? (
        <div className="mt-4 flex justify-center">
          <Button size="sm" onClick={() => void q.fetchNextPage()} busy={q.isFetchingNextPage}>
            Show more
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** The days something happened, newest first. Quiet days are left out; small ones say "hidden". */
function Days({ series }: { series: TrendSeries }) {
  const days = series.points.filter((p) => pointState(p, series) !== 'before' && p.value !== 0).reverse();
  const max = Math.max(1, ...days.map((p) => p.value ?? 0));
  if (!days.length) return <Empty title="This fills in day by day">Try a longer window to see further back.</Empty>;
  return (
    <ul className="flex flex-col">
      {days.map((p, i) => (
        <li key={p.bucketStart} className="grid min-h-[48px] grid-cols-[72px_1fr_auto] items-center gap-3 border-b border-edge text-[14px] last:border-b-0">
          <span className="text-fg-soft">{bucketLabel(p.bucketStart)}</span>
          <Bar share={(p.value ?? 0) / max} hidden={p.value == null} delay={Math.min(i, 8) * 0.05} label={bucketLabel(p.bucketStart)} />
          <span className="min-w-[36px] text-right font-semibold tabular-nums">{p.value ?? <Hidden />}</span>
        </li>
      ))}
    </ul>
  );
}
