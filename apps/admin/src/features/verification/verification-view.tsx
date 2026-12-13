'use client';

import type { ReviewDecisionReason, VerificationCase } from '@alarina/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, Clock3, Hourglass, Inbox, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Page } from '@/components/shell/page';
import { Chip } from '@/components/ui/controls';
import { CountUp, ErrorNote, Ring, Skeleton, useNow } from '@/components/ui/data';
import { PillTabs } from '@/components/ui/tabs';
import { Tile, TileHead } from '@/components/ui/tile';
import { api, ApiError } from '@/lib/api';
import { useCalm } from '@/lib/appearance';
import { useApi } from '@/lib/query';
import { Stagger } from '@/motion/stagger';
import { CaseSheet } from './case-sheet';
import { decisionLabel, errorText, reasonShort } from './copy';
import { countByReason, decidedToday, decisionOf, formatWait, nextAfter, oldestFirst, oldestWaitMs, QUEUE_PAGE_LIMIT, shareOlderThanDay, step } from './logic';
import { CaseRows, reasonIcon } from './queue';

const OPEN_PATH = '/admin/verifications';
const DECIDED_PATH = '/admin/verifications?scope=DECIDED';

type View = 'open' | 'decided';

export function VerificationView() {
  const qc = useQueryClient();
  const now = useNow(30_000);
  const open = useApi<VerificationCase[]>(OPEN_PATH);
  const decided = useApi<VerificationCase[]>(DECIDED_PATH);
  const [view, setView] = useState<View>('open');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Cases decided here leave the list at once; the refetch confirms it.
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());

  const queue = useMemo(() => oldestFirst(open.data ?? []).filter((c) => !gone.has(c.id)), [open.data, gone]);
  const recent = decided.data ?? [];
  const visible = view === 'open' ? queue : recent;
  const knownIds = useMemo(() => new Set(visible.map((c) => c.id)), [visible]);
  const current = visible.find((c) => c.id === selectedId) ?? null;
  const index = current ? visible.indexOf(current) : -1;

  const share = shareOlderThanDay(queue, now);
  const oldest = oldestWaitMs(queue, now);
  const today = decided.data ? decidedToday(decided.data, now) : null;
  const byReason = countByReason(queue);
  const truncated = (open.data?.length ?? 0) >= QUEUE_PAGE_LIMIT;

  const leave = (id: string) => {
    const next = nextAfter(queue, id);
    setGone((s) => new Set(s).add(id));
    void qc.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === 'string' && q.queryKey[0].startsWith(OPEN_PATH) });
    setSelectedId(next?.id ?? null);
    if (!next) toast.success('Queue clear. Lovely work.');
  };

  const decide = useMutation<VerificationCase, Error, { c: VerificationCase; reason: ReviewDecisionReason }>({
    mutationFn: ({ c, reason }) => api<VerificationCase>(`${OPEN_PATH}/${c.id}/decision`, { method: 'POST', body: { reason } }),
    onSuccess: (_res, { c, reason }) => {
      toast.success(decisionOf(reason) === 'APPROVED' ? 'Approved. Identity confirmed.' : 'Marked as failed.', { description: decisionLabel(reason) });
      leave(c.id);
    },
    onError: (e, { c }) => {
      // Already decided (by someone else, or a stale list): move on rather than block.
      if (e instanceof ApiError && e.status === 404) {
        toast(errorText(e));
        leave(c.id);
        return;
      }
      toast.error(errorText(e));
    },
  });

  const chips = (
    <>
      <Chip tone={queue.length ? 'warn' : 'ok'} dot>
        {open.data ? `${queue.length}${truncated ? '+' : ''} waiting` : 'Loading…'}
      </Chip>
      {oldest != null && <Chip tone={oldest > 86_400_000 ? 'warn' : 'neutral'}>Oldest {formatWait(oldest)}</Chip>}
      {today != null && <Chip tone="accent">{today} decided today</Chip>}
    </>
  );

  return (
    <Page title="Verification" sub="ID checks that need a person’s eye. Evidence stays in the provider’s portal." chips={chips}>
      {open.error ? (
        <ErrorNote error={new Error(errorText(open.error))} onRetry={() => void open.refetch()} />
      ) : (
        <Stagger className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <HeroTile loading={open.isLoading} count={queue.length} share={share} truncated={truncated} />
          <Tile tone="glass">
            <TileHead title="Oldest wait" right={<Hourglass className="size-4 text-fg-soft" />} />
            <div className="font-display text-[34px] font-bold leading-none tracking-tight tabular-nums">{open.isLoading ? '—' : formatWait(oldest)}</div>
            <p className="mt-2 text-[12px] text-fg-faint">{oldest != null && oldest > 86_400_000 ? 'Worth a look first.' : 'Everyone’s moving along nicely.'}</p>
          </Tile>
          <Tile tone="glass">
            <TileHead title="Decided today" right={<CheckCheck className="size-4 text-fg-soft" />} />
            <CountUp value={today} className="block font-display text-[34px] font-bold leading-none tracking-tight" />
            <p className="mt-2 text-[12px] text-fg-faint">{recent.length ? `${recent.length} in the last 30 days` : 'Lagos time'}</p>
          </Tile>
          <ReasonTile buckets={byReason} total={queue.length} loading={open.isLoading} />
          <Tile tone="ink" className="md:col-span-2 xl:col-span-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 size-5 shrink-0" />
              <div>
                <h3 className="text-[15px] font-semibold">Identity, not character</h3>
                <p className="mt-1 text-[12.5px] opacity-75">
                  A verified ID confirms who someone is. It isn’t proof that they’re safe, honest or suitable, so members never see it described that way.
                </p>
              </div>
            </div>
          </Tile>
        </Stagger>
      )}

      <Tile tone="glass" className="p-4 sm:p-5">
        <TileHead
          title={view === 'open' ? 'Waiting, oldest first' : 'Decided in the last 30 days'}
          sub={view === 'open' ? 'Open a case to review it in the provider’s portal, then decide here.' : 'Read only, newest first.'}
          right={view === 'open' ? <Clock3 className="size-4 text-fg-soft" /> : <Inbox className="size-4 text-fg-soft" />}
        />
        <ListBody view={view} open={open} decided={decided} visible={visible} selectedId={selectedId} now={now} onOpen={setSelectedId} />
      </Tile>

      <PillTabs<View>
        label="Verification views"
        value={view}
        onChange={(v) => {
          setView(v);
          setSelectedId(null);
        }}
        options={[
          { value: 'open', label: 'Waiting', count: queue.length },
          { value: 'decided', label: 'Recently decided', count: decided.data ? recent.length : undefined },
        ]}
      />

      <CaseSheet
        current={current}
        index={index}
        total={visible.length}
        now={now}
        readOnly={view === 'decided'}
        busy={decide.isPending}
        knownIds={knownIds}
        onClose={() => setSelectedId(null)}
        onMove={(d) => {
          const s = step(visible, selectedId, d);
          if (s) setSelectedId(s.id);
        }}
        onJump={setSelectedId}
        onDecide={(c, reason) => decide.mutate({ c, reason })}
      />
    </Page>
  );
}

function HeroTile({ loading, count, share, truncated }: { loading: boolean; count: number; share: number | null; truncated: boolean }) {
  const calm = useCalm();
  if (!loading && count === 0) {
    return (
      <Tile tone="mint" className="md:col-span-2 xl:row-span-2">
        <div className="flex h-full flex-col justify-between gap-6">
          <div className="text-[13px] font-semibold opacity-75">Review queue</div>
          <div>
            <motion.div
              initial={calm ? false : { scale: 0.6, rotate: -12, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 16, delay: calm ? 0 : 0.2 }}
            >
              <CheckCheck className="size-12" />
            </motion.div>
            <div className="mt-3 font-display text-[30px] font-bold leading-tight tracking-tight">All caught up</div>
            <p className="mt-1 max-w-sm text-[13px] opacity-75">Every check has a decision. New cases will appear here as results come in.</p>
          </div>
        </div>
      </Tile>
    );
  }
  return (
    <Tile tone="sand" className="md:col-span-2 xl:row-span-2">
      <div className="flex h-full flex-col justify-between gap-6">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold opacity-75">Waiting for a decision</span>
          {truncated && <span className="rounded-pill bg-tile-fg/10 px-2.5 py-1 text-[11.5px] font-semibold">Oldest {QUEUE_PAGE_LIMIT} shown</span>}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            {loading ? (
              <Skeleton className="h-[72px] w-28 bg-tile-fg/10" />
            ) : (
              <CountUp value={count} className="block font-display text-[56px] font-bold sm:text-[76px] leading-none tracking-[-0.03em]" />
            )}
            <p className="mt-2 text-[13px] opacity-75">{count === 1 ? 'case' : 'cases'} in review</p>
          </div>
          <Ring
            value={share ?? 0}
            size={128}
            stroke={11}
            color="var(--tile-fg)"
            label={share == null ? '—' : `${Math.round(share * 100)}%`}
            sub="over a day"
          />
        </div>
      </div>
    </Tile>
  );
}

function ReasonTile({ buckets, total, loading }: { buckets: ReturnType<typeof countByReason>; total: number; loading: boolean }) {
  const calm = useCalm();
  return (
    <Tile tone="glass" className="md:col-span-2 xl:col-span-2">
      <TileHead title="Why they’re here" sub="Reasons the provider sent for review" />
      {loading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6" />
          <Skeleton className="h-6" />
        </div>
      ) : buckets.length === 0 ? (
        <p className="text-[13px] text-fg-soft">Clear skies. Every result came back clean.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {buckets.map((b, i) => {
            const Icon = reasonIcon(b.reason);
            return (
              <li key={b.reason ?? 'none'} className="grid grid-cols-[18px_96px_1fr_28px] items-center gap-2 sm:grid-cols-[18px_150px_1fr_28px] sm:gap-3 text-[12.5px]">
                <Icon className="size-4 text-fg-soft" />
                <span className="truncate">{reasonShort(b.reason)}</span>
                <span className="h-2 overflow-hidden rounded-full bg-[rgb(127_127_127/0.2)]">
                  <motion.span
                    className="block h-full rounded-full bg-hue-sand"
                    initial={calm ? false : { width: 0 }}
                    animate={{ width: `${(b.count / Math.max(1, total)) * 100}%` }}
                    transition={{ duration: calm ? 0 : 0.9, delay: calm ? 0 : 0.15 + i * 0.08, ease: [0.2, 0.8, 0.2, 1] }}
                  />
                </span>
                <span className="text-right font-semibold tabular-nums">{b.count}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Tile>
  );
}

function ListBody({
  view,
  open,
  decided,
  visible,
  selectedId,
  now,
  onOpen,
}: {
  view: View;
  open: { isLoading: boolean; error: unknown };
  decided: { isLoading: boolean; error: unknown; refetch: () => unknown };
  visible: VerificationCase[];
  selectedId: string | null;
  now: number;
  onOpen: (id: string) => void;
}) {
  const q = view === 'open' ? open : decided;
  if (q.isLoading) {
    return (
      <div className="flex flex-col gap-1.5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-[60px] rounded-card" />
        ))}
      </div>
    );
  }
  if (q.error) {
    // The open-queue error is already shown above the tiles.
    return view === 'decided' ? <ErrorNote error={new Error(errorText(q.error))} onRetry={() => void decided.refetch()} /> : null;
  }
  if (!visible.length) {
    return (
      <Tile tone="mint" className="flex items-center gap-4">
        <CheckCheck className="size-6 shrink-0" />
        <div>
          <p className="text-[14px] font-semibold">{view === 'open' ? 'You’re all caught up' : 'Fresh start'}</p>
          <p className="text-[12.5px] opacity-75">
            {view === 'open' ? 'Every check has a decision. Enjoy the calm.' : 'Decisions from the last 30 days will gather here.'}
          </p>
        </div>
      </Tile>
    );
  }
  return <CaseRows cases={visible} selectedId={selectedId} now={now} mode={view} onOpen={onOpen} />;
}
