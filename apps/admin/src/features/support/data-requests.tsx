'use client';

import { CalendarClock, CheckCircle2, Hourglass, Info, MessageSquareX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import {
  MAX_PRIVACY_DETAILS,
  PRIVACY_REQUEST_STATUS_LABELS,
  PRIVACY_REQUEST_TYPES,
  type PrivacyRequestAdminView,
  type PrivacyRequestStatus,
} from '@alarina/shared';
import { useApi, useApiRequest } from '@/lib/query';
import { cn } from '@/lib/cn';
import { day, dayTime } from '@/lib/format';
import { Button, Chip } from '@/components/ui/controls';
import { ErrorNote, useNow } from '@/components/ui/data';
import { DataTable, columns } from '@/components/ui/table';
import { Segmented } from '@/components/ui/tabs';
import { Sheet } from '@/components/ui/sheet';
import { Tile, TileHead } from '@/components/ui/tile';
import { deadlineLabel, deadlineOf, isOpenRequest, RESPONSE_TARGET_DAYS, remaining, staffMessage, type Deadline } from './logic';

type Scope = 'OPEN' | 'CLOSED';
type Next = 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED';

export function privacyListPath(scope: Scope): string {
  return `/admin/privacy-requests?status=${scope}`;
}

const STATUS_TONE: Record<PrivacyRequestStatus, 'warn' | 'accent' | 'ok' | 'neutral'> = {
  RECEIVED: 'warn',
  IN_PROGRESS: 'accent',
  COMPLETED: 'ok',
  REJECTED: 'neutral',
};

/** A deadline pill: coral once within a week of the target or past it. */
export function DeadlinePill({ d }: { d: Deadline }) {
  const hot = d.tone !== 'ok';
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-pill px-2.5 text-[11.5px] font-semibold',
        hot ? 'tile-solid bg-tile-coral' : 'border border-edge bg-[var(--glass)] text-fg-soft',
      )}
    >
      {hot && <CalendarClock className="size-3" />}
      {deadlineLabel(d)}
    </span>
  );
}

const col = columns<PrivacyRequestAdminView>();
const COLS = col.columns([
  col.accessor('type', {
    header: 'Request',
    cell: (info) => <span className="font-semibold">{PRIVACY_REQUEST_TYPES[info.getValue()]}</span>,
  }),
  col.accessor((r) => r.requesterName ?? '', {
    id: 'member',
    header: 'Member',
    cell: (info) => (
      <span className="flex flex-col">
        <span>{info.row.original.requesterName ?? '—'}</span>
        <span className="text-[11.5px] text-fg-faint">{info.row.original.requesterPhoneMasked}</span>
      </span>
    ),
  }),
  col.accessor((r) => new Date(r.createdAt).getTime(), {
    id: 'received',
    header: 'Received',
    cell: (info) => <span className="tabular-nums text-fg-soft">{day(info.row.original.createdAt)}</span>,
  }),
  col.accessor((r) => (isOpenRequest(r) ? new Date(r.createdAt).getTime() : Number.MAX_SAFE_INTEGER), {
    id: 'due',
    header: 'Respond by',
    cell: (info) => {
      const r = info.row.original;
      if (!isOpenRequest(r)) return <span className="text-fg-faint">Done {day(r.completedAt)}</span>;
      const d = deadlineOf(r.createdAt, Date.now());
      return (
        <span className="flex flex-wrap items-center gap-2">
          <span className="tabular-nums">{day(d.due)}</span>
          <DeadlinePill d={d} />
        </span>
      );
    },
  }),
  col.accessor('status', {
    header: 'Status',
    cell: (info) => (
      <Chip tone={STATUS_TONE[info.getValue()]} dot>
        {PRIVACY_REQUEST_STATUS_LABELS[info.getValue()]}
      </Chip>
    ),
  }),
]);

/** Correction and objection requests (copies of data and deletions are self-serve). */
export function DataRequests() {
  const [scope, setScope] = useState<Scope>('OPEN');
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useApi<PrivacyRequestAdminView[]>(privacyListPath(scope));
  const rows = q.data ?? [];
  const current = rows.find((r) => r.id === openId) ?? null;

  return (
    <Tile>
      <TileHead
        title="Data requests"
        sub="Corrections and objections. Copies of data and deletions are self-serve, so they don’t queue here."
        right={
          <Segmented
            label="Request scope"
            size="sm"
            value={scope}
            onChange={(v) => {
              setOpenId(null);
              setScope(v);
            }}
            options={[
              { value: 'OPEN', label: 'Open' },
              { value: 'CLOSED', label: 'Closed' },
            ]}
          />
        }
      />
      {q.error ? (
        <ErrorNote error={new Error(staffMessage(q.error))} onRetry={() => void q.refetch()} />
      ) : (
        <DataTable
          columns={COLS}
          data={rows}
          loading={q.isLoading}
          onRowClick={(r) => setOpenId(r.id)}
          emptyTitle={scope === 'OPEN' ? 'Every request is handled' : 'Handled requests rest here'}
          emptyText={scope === 'OPEN' ? 'New corrections and objections appear here, oldest first.' : 'Details are cleared 90 days after completion.'}
        />
      )}
      <p className="mt-4 flex items-start gap-2 text-[12px] text-fg-faint">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        Respond-by dates are our {RESPONSE_TARGET_DAYS}-day working target from when the member asked. You can’t handle your own request, and
        never ask members to send identity documents here.
      </p>
      <RequestSheet r={current} scope={scope} onClose={() => setOpenId(null)} />
    </Tile>
  );
}

const NEXT_COPY: Record<Next, { button: string; title: string; effect: string; done: string }> = {
  IN_PROGRESS: {
    button: 'Mark in progress',
    title: 'Mark as being handled?',
    effect: 'The member sees “Being handled” on their request.',
    done: 'Marked in progress',
  },
  COMPLETED: {
    button: 'Complete',
    title: 'Complete this request?',
    effect: 'The member sees it as completed, with your reply if you wrote one. It leaves the open queue.',
    done: 'Request completed',
  },
  REJECTED: {
    button: 'Close with explanation',
    title: 'Close with your explanation?',
    effect: 'The member sees it as closed with your reply. It leaves the open queue.',
    done: 'Request closed',
  },
};

function RequestSheet({ r, scope, onClose }: { r: PrivacyRequestAdminView | null; scope: Scope; onClose: () => void }) {
  const now = useNow();
  const [reply, setReply] = useState('');
  const [confirm, setConfirm] = useState<Next | null>(null);
  const update = useApiRequest<{ id: string; status: Next; response?: string }>(
    ({ id, ...body }) => ({ method: 'PATCH', path: `/admin/privacy-requests/${id}`, body }),
    ['/admin/privacy-requests'],
  );

  function close() {
    setReply('');
    setConfirm(null);
    update.reset();
    onClose();
  }

  function apply() {
    if (!r || !confirm) return;
    const status = confirm;
    update.mutate(
      { id: r.id, status, response: reply.trim() || undefined },
      {
        onSuccess: () => {
          toast.success(NEXT_COPY[status].done);
          close();
        },
        onError: (e) => {
          setConfirm(null);
          toast.error(staffMessage(e));
        },
      },
    );
  }

  const open = r !== null;
  const editable = r !== null && scope === 'OPEN' && isOpenRequest(r);
  const d = r && isOpenRequest(r) ? deadlineOf(r.createdAt, now) : null;
  const left = remaining(reply, MAX_PRIVACY_DETAILS);

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(o) => !o && close()}
        title={r ? PRIVACY_REQUEST_TYPES[r.type] : 'Request'}
        description={r ? `${r.requesterName ?? 'Member'} · ${r.requesterPhoneMasked}` : undefined}
        footer={
          editable && r ? (
            <>
              {r.status === 'RECEIVED' && (
                <Button size="sm" icon={<Hourglass className="size-3.5" />} onClick={() => setConfirm('IN_PROGRESS')}>
                  {NEXT_COPY.IN_PROGRESS.button}
                </Button>
              )}
              <Button size="sm" disabled={!reply.trim()} icon={<MessageSquareX className="size-3.5" />} onClick={() => setConfirm('REJECTED')}>
                {NEXT_COPY.REJECTED.button}
              </Button>
              <Button size="sm" variant="primary" icon={<CheckCircle2 className="size-3.5" />} onClick={() => setConfirm('COMPLETED')}>
                {NEXT_COPY.COMPLETED.button}
              </Button>
            </>
          ) : undefined
        }
      >
        {r && (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-2 gap-3">
              <Fact label="Received">{dayTime(r.createdAt)}</Fact>
              <Fact label="Status">
                <Chip tone={STATUS_TONE[r.status]} dot>
                  {PRIVACY_REQUEST_STATUS_LABELS[r.status]}
                </Chip>
              </Fact>
              {d ? (
                <Fact label="Respond by">
                  <span className="flex flex-wrap items-center gap-2">
                    {day(d.due)} <DeadlinePill d={d} />
                  </span>
                </Fact>
              ) : (
                <Fact label="Finished">{dayTime(r.completedAt)}</Fact>
              )}
            </div>
            <section>
              <h4 className="mb-1.5 text-[12.5px] font-semibold text-fg-soft">What they asked</h4>
              <p className="glass whitespace-pre-wrap rounded-card p-3.5 text-[13.5px] leading-relaxed">{r.details ?? '—'}</p>
            </section>
            {r.response && (
              <section>
                <h4 className="mb-1.5 text-[12.5px] font-semibold text-fg-soft">Our reply</h4>
                <p className="whitespace-pre-wrap rounded-card bg-accent-soft p-3.5 text-[13.5px] leading-relaxed">{r.response}</p>
              </section>
            )}
            {editable && (
              <section className="flex flex-col gap-1.5">
                <label htmlFor="privacy-reply" className="text-[12.5px] font-semibold text-fg-soft">
                  {r.response ? 'Replace the reply (optional)' : 'Reply to the member'}
                </label>
                <textarea
                  id="privacy-reply"
                  rows={4}
                  value={reply}
                  maxLength={MAX_PRIVACY_DETAILS}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="What you changed, or why it can’t be done…"
                  className="glass w-full resize-none rounded-card px-3.5 py-3 text-[13.5px] text-fg placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-accent"
                />
                <span className="flex justify-between text-[11.5px] text-fg-faint">
                  <span>Closing with an explanation needs a reply.</span>
                  <span className={cn('tabular-nums', left < 80 && 'text-warn')}>{left.toLocaleString('en-NG')}</span>
                </span>
              </section>
            )}
            {update.error ? <ErrorNote error={new Error(staffMessage(update.error))} /> : null}
          </div>
        )}
      </Sheet>

      <Sheet
        side="center"
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm ? NEXT_COPY[confirm].title : ''}
        description={confirm ? NEXT_COPY[confirm].effect : undefined}
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
              Not yet
            </Button>
            <Button size="sm" variant="primary" busy={update.isPending} onClick={apply}>
              {confirm ? NEXT_COPY[confirm].button : 'Confirm'}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-fg-soft">
          {reply.trim() ? 'Your reply goes with it. ' : ''}This is logged with your account.
        </p>
      </Sheet>
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-[11.5px] font-semibold uppercase tracking-wider text-fg-faint">{label}</div>
      <div className="mt-1 text-[13.5px]">{children}</div>
    </div>
  );
}
