'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Check, Pause, Play, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  RECOMMENDER_DECLINE_REASONS,
  RECOMMENDER_PAUSE_REASONS,
  type AdminRecommenderDecision,
  type AdminRecommenderDetail,
  type AdminRecommenderRow,
  type RecommenderStatus,
} from '@alarina/shared';
import { Page } from '@/components/shell/page';
import { Button, Chip } from '@/components/ui/controls';
import { Empty, ErrorNote, Skeleton } from '@/components/ui/data';
import { Sheet } from '@/components/ui/sheet';
import { Segmented } from '@/components/ui/tabs';
import { Tile, TileHead } from '@/components/ui/tile';
import { useApi, useApiAction } from '@/lib/query';
import { cn } from '@/lib/cn';
import { ago, day } from '@/lib/format';
import { useStaff } from '@/lib/session';
import { staffMessage } from '@/features/support/logic';
import { useMediaQuery } from '@/features/support/hooks';
import { detailPath, EMPTY_COPY, listPath, reasonLabel, standing, STATUS_CHIP, STATUS_TABS, vouchedLine } from './logic';

/**
 * Recommenders (ADR 0064): approve who may vouch for people, and watch how the people they
 * vouched for are doing. Every list and every opened application is audited by the API.
 */
export function RecommendersScreen() {
  const wide = useMediaQuery('(min-width: 1024px)');
  const [status, setStatus] = useState<RecommenderStatus>('PENDING');
  const [selected, setSelected] = useState<string | null>(null);
  const waiting = useApi<AdminRecommenderRow[]>(listPath('PENDING'));
  const list = useApi<AdminRecommenderRow[]>(listPath(status));
  const items = list.data ?? [];

  return (
    <Page
      title="Recommenders"
      sub="You approve recommenders. They vouch for the singles they bring in, so every member traces back to someone you trust."
    >
      <div className={cn('grid gap-4', wide && 'grid-cols-[minmax(320px,420px)_minmax(0,1fr)]')}>
        <Tile className="flex max-h-[calc(100dvh-240px)] min-h-[420px] flex-col">
          <TileHead title="Applications and recommenders" sub="Oldest waiting first" right={<ShieldCheck className="size-5 text-fg-faint" />} />
          <Segmented
            label="Recommender status"
            size="sm"
            options={STATUS_TABS.map((t) => ({ ...t, count: t.value === 'PENDING' ? (waiting.data?.length ?? undefined) : undefined }))}
            value={status}
            onChange={(v) => {
              setStatus(v);
              setSelected(null);
            }}
            className="mb-3 self-start"
          />
          <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
            {list.isLoading ? (
              <div className="flex flex-col gap-2">
                {Array.from({ length: 4 }, (_, i) => (
                  <Skeleton key={i} className="h-[70px]" />
                ))}
              </div>
            ) : list.error ? (
              <ErrorNote error={new Error(staffMessage(list.error))} onRetry={() => void list.refetch()} />
            ) : !items.length ? (
              <Empty title={EMPTY_COPY[status].title}>{EMPTY_COPY[status].text}</Empty>
            ) : (
              <ul className="flex flex-col gap-1">
                {items.map((r) => (
                  <li key={r.userId}>
                    <button
                      onClick={() => setSelected(r.userId)}
                      aria-current={r.userId === selected ? 'true' : undefined}
                      className={cn(
                        'w-full rounded-card px-3 py-2.5 text-left transition-colors hover:bg-[var(--glass-hover)]',
                        r.userId === selected && 'bg-[var(--glass-hover)] ring-1 ring-edge',
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold">{r.firstName ?? 'No name yet'}</span>
                        <span className="shrink-0 text-[12px] text-fg-faint">{ago(r.status === 'PENDING' ? r.appliedAt : (r.decidedAt ?? r.appliedAt))}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-fg-soft">{r.email ?? r.emailMasked}</span>
                      {r.status !== 'PENDING' && <span className="mt-0.5 block truncate text-[12.5px] text-fg-faint">{vouchedLine(r)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Tile>

        {wide ? (
          <Tile className="flex max-h-[calc(100dvh-240px)] min-h-[420px] flex-col overflow-y-auto">
            {selected ? (
              <Detail key={selected} userId={selected} />
            ) : (
              <div className="grid flex-1 place-items-center">
                <Empty title="Pick someone to review">Their application, the people they vouched for, and how those people are doing.</Empty>
              </div>
            )}
          </Tile>
        ) : (
          <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)} title="Recommender" description="Their application and track record.">
            {selected && <Detail key={selected} userId={selected} />}
          </Sheet>
        )}
      </div>
    </Page>
  );
}

function Detail({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const { me } = useStaff();
  const path = detailPath(userId);
  const q = useApi<AdminRecommenderDetail>(path);
  const act = useApiAction<AdminRecommenderDecision, AdminRecommenderDetail>('POST', `${path}/decision`, ['/admin/recommenders']);
  const [asking, setAsking] = useState<'DECLINE' | 'PAUSE' | null>(null);

  if (q.isLoading) return <Skeleton className="h-64" />;
  if (q.error || !q.data) return <ErrorNote error={new Error(staffMessage(q.error))} onRetry={() => void q.refetch()} />;
  const r = q.data;
  const chip = STATUS_CHIP[r.status];
  const mine = me.id === r.userId;
  const health = standing(r);

  function decide(body: AdminRecommenderDecision, done: string) {
    act.mutate(body, {
      onSuccess: (res) => {
        qc.setQueryData([path], res);
        setAsking(null);
        toast.success(done);
      },
      onError: (e) => toast.error(staffMessage(e)),
    });
  }

  const reasons = asking === 'DECLINE' ? RECOMMENDER_DECLINE_REASONS : RECOMMENDER_PAUSE_REASONS;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-bold tracking-tight">{r.firstName ?? 'No name yet'}</h2>
          <p className="text-[13px] text-fg-soft">{r.email ?? r.emailMasked}</p>
          <p className="mt-1 text-[12.5px] text-fg-faint">
            On MyAlárinà since {day(r.accountCreatedAt)} · {r.friends} friend{r.friends === 1 ? '' : 's'}
          </p>
        </div>
        <Chip tone={chip.tone} dot>
          {chip.label}
        </Chip>
      </div>

      <section>
        <h3 className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-fg-faint">In their words</h3>
        <p className="whitespace-pre-wrap rounded-card bg-[var(--glass)] p-3 text-[14px] leading-relaxed">{r.about ?? '—'}</p>
        {r.heardFrom && <p className="mt-2 text-[13px] text-fg-soft">Heard about us from: {r.heardFrom}</p>}
        <p className="mt-2 text-[12.5px] text-fg-faint">
          Applied {day(r.appliedAt)}
          {r.decidedAt ? ` · decided ${day(r.decidedAt)}` : ''}
          {reasonLabel(r.reasonCode) ? ` · ${reasonLabel(r.reasonCode)}` : ''}
        </p>
      </section>

      {r.status !== 'PENDING' && (
        <section className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-card bg-[var(--glass)] p-3">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-fg-faint">Vouched for</p>
            <p className="mt-1 text-[15px] font-semibold">{vouchedLine(r)}</p>
            {r.circles.length > 0 && (
              <ul className="mt-2 flex flex-col gap-0.5 text-[13px] text-fg-soft">
                {r.circles.map((c) => (
                  <li key={c.id}>
                    {c.name ?? `${r.firstName ?? 'Their'}'s Singles Circle`} · {c.activeMembers} member{c.activeMembers === 1 ? '' : 's'}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="rounded-card bg-[var(--glass)] p-3">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-fg-faint">How they’re doing</p>
            <p className={cn('mt-1 text-[15px] font-semibold', health.tone === 'bad' && 'text-bad', health.tone === 'warn' && 'text-warn')}>{health.text}</p>
            <p className="mt-1 text-[12.5px] text-fg-faint">Counts only. Open a member from Members or Safety for detail.</p>
          </div>
        </section>
      )}

      {mine ? (
        <p className="text-[13px] text-fg-soft">Someone else on the team decides on your own account.</p>
      ) : asking ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-[14px] font-semibold">{asking === 'DECLINE' ? 'Why not this time?' : 'Why pause them?'}</h3>
          <p className="text-[12.5px] text-fg-soft">
            {asking === 'DECLINE'
              ? 'They aren’t told the reason. They can apply again after 30 days.'
              : 'They can’t bring anyone new in or recommend anyone. People they already vouched for keep their place.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(reasons).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={asking === 'DECLINE' ? 'glass' : 'danger'}
                busy={act.isPending}
                onClick={() => decide({ decision: asking, reason: key as AdminRecommenderDecision['reason'] }, asking === 'DECLINE' ? 'Application not approved' : 'Recommender paused')}
              >
                {label}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>
              Cancel
            </Button>
          </div>
        </section>
      ) : (
        <div className="flex flex-wrap gap-2">
          {(r.status === 'PENDING' || r.status === 'DECLINED') && (
            <Button variant="primary" icon={<Check className="size-4" />} busy={act.isPending} onClick={() => decide({ decision: 'APPROVE' }, 'Approved. They can vouch for people now')}>
              Approve
            </Button>
          )}
          {r.status === 'PENDING' && (
            <Button icon={<X className="size-4" />} onClick={() => setAsking('DECLINE')}>
              Not this time
            </Button>
          )}
          {r.status === 'APPROVED' && (
            <Button variant="danger" icon={<Pause className="size-4" />} onClick={() => setAsking('PAUSE')}>
              Pause
            </Button>
          )}
          {r.status === 'PAUSED' && (
            <Button variant="primary" icon={<Play className="size-4" />} busy={act.isPending} onClick={() => decide({ decision: 'RESTORE' }, 'Restored')}>
              Restore
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
