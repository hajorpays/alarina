'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { Bot, Filter, ShieldCheck, User, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { ago, dayTime, shortId } from '@/lib/format';
import { Button, Chip, Input } from '@/components/ui/controls';
import { CountUp, ErrorNote, useNow } from '@/components/ui/data';
import { Sheet } from '@/components/ui/sheet';
import { columns, DataTable } from '@/components/ui/table';
import { Tile, TileHead } from '@/components/ui/tile';
import { Stagger } from '@/motion/stagger';
import { actionLabel, auditPath, CATEGORY, categoryOf, KNOWN_ACTIONS, metadataText, nextBefore, type AuditEntry, type Category } from './logic';

export function ActionChip({ action, onClick }: { action: string; onClick?: () => void }) {
  const c = CATEGORY[categoryOf(action)];
  const style = { color: c.color, background: `color-mix(in srgb, ${c.color} 16%, transparent)` };
  const cls = 'inline-flex h-6 items-center gap-1.5 rounded-pill px-2.5 text-[11.5px] font-semibold';
  const body = (
    <>
      <span className="size-1.5 rounded-full bg-current" />
      {actionLabel(action)}
    </>
  );
  return onClick ? (
    <button
      type="button"
      title={`Show only ${action}`}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`${cls} transition hover:brightness-125`}
      style={style}
    >
      {body}
    </button>
  ) : (
    <span className={cls} style={style} title={action}>
      {body}
    </span>
  );
}

const ACTOR_ICON = { ADMIN: ShieldCheck, USER: User, SYSTEM: Bot } as const;

function Actor({ e }: { e: AuditEntry }) {
  const Icon = ACTOR_ICON[e.actorType];
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className="size-3.5 text-fg-faint" />
      {e.actorUserId ? <span className="font-mono text-[12px]">{shortId(e.actorUserId)}</span> : <span className="text-fg-soft">{e.actorType === 'SYSTEM' ? 'System' : '—'}</span>}
    </span>
  );
}

function When({ iso }: { iso: string }) {
  useNow(); // refresh "3 min ago" each minute
  return (
    <time dateTime={iso} title={new Date(iso).toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'long' })}>
      {ago(iso)}
    </time>
  );
}

/** Columns are built per filter callback, so they're made once via useMemo in the component. */
function buildColumns(onAction: (a: string) => void) {
  const col = columns<AuditEntry>();
  return col.columns([
    col.accessor('createdAt', { header: 'When', cell: (c) => <When iso={c.getValue()} /> }),
    col.accessor('action', { header: 'Action', cell: (c) => <ActionChip action={c.getValue()} onClick={() => onAction(c.getValue())} /> }),
    col.accessor('actorUserId', { header: 'By', cell: (c) => <Actor e={c.row.original} />, enableSorting: false }),
    col.accessor('targetType', {
      header: 'On',
      enableSorting: false,
      cell: (c) => {
        const e = c.row.original;
        if (!e.targetType && !e.targetId) return <span className="text-fg-faint">—</span>;
        return (
          <span className="text-fg-soft">
            {e.targetType ?? 'item'} {e.targetId && <span className="font-mono text-[12px] text-fg">{e.targetId.length > 12 ? shortId(e.targetId) : e.targetId}</span>}
          </span>
        );
      },
    }),
    col.accessor('id', { header: '#', cell: (c) => <span className="font-mono text-[12px] text-fg-faint">{c.getValue()}</span> }),
  ]);
}

export function AuditLog() {
  const [filter, setFilter] = useState<{ draft: string; action?: string }>({ draft: '' });
  const { draft, action } = filter;
  const [open, setOpen] = useState<AuditEntry | null>(null);

  const q = useInfiniteQuery({
    queryKey: ['/admin/audit-logs', action ?? null, 'pages'],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => api<AuditEntry[]>(auditPath(action, pageParam)),
    getNextPageParam: (last) => nextBefore(last),
  });
  const rows = useMemo(() => q.data?.pages.flat() ?? [], [q.data]);

  const applyAction = (a: string | undefined) => setFilter({ draft: a ?? '', action: a });
  const cols = useMemo(() => buildColumns((a) => setFilter({ draft: a, action: a })), []);

  const byCategory = useMemo(() => {
    const out: Partial<Record<Category, number>> = {};
    for (const r of rows) out[categoryOf(r.action)] = (out[categoryOf(r.action)] ?? 0) + 1;
    return out;
  }, [rows]);
  const staffActions = rows.filter((r) => r.actorType === 'ADMIN').length;

  function submit(e: FormEvent) {
    e.preventDefault();
    applyAction(draft.trim() || undefined);
  }

  return (
    <div className="flex flex-col gap-4">
      <Stagger className="grid gap-4 sm:grid-cols-3">
        <Tile tone="sky">
          <div className="text-[12.5px] font-medium opacity-75">Entries loaded</div>
          <CountUp value={q.data ? rows.length : null} className="mt-1 block font-display text-[36px] font-bold leading-none tracking-tight" />
          <div className="mt-1.5 text-[12px] opacity-70">{q.hasNextPage ? 'More below' : q.data ? 'That’s everything' : ' '}</div>
        </Tile>
        <Tile>
          <div className="text-[12.5px] font-medium opacity-75">By staff</div>
          <CountUp value={q.data ? staffActions : null} className="mt-1 block font-display text-[36px] font-bold leading-none tracking-tight" />
          <div className="mt-1.5 text-[12px] opacity-70">Of the entries loaded</div>
        </Tile>
        <Tile>
          <div className="text-[12.5px] font-medium opacity-75">Latest</div>
          <div className="mt-1 font-display text-[24px] font-bold leading-tight tracking-tight">{rows[0] ? <When iso={rows[0].createdAt} /> : '—'}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(Object.keys(byCategory) as Category[]).map((c) => (
              <span key={c} className="inline-flex items-center gap-1 text-[11.5px] text-fg-soft">
                <span className="size-2 rounded-full" style={{ background: CATEGORY[c].color }} />
                {CATEGORY[c].label} {byCategory[c]}
              </span>
            ))}
          </div>
        </Tile>
      </Stagger>

      <Tile>
        <TileHead
          title="Entries"
          sub="Newest first. Recorded once, never changed."
          right={
            action ? (
              <Chip tone="accent">
                <Filter className="size-3" />
                {action}
                <button type="button" aria-label="Clear filter" onClick={() => applyAction(undefined)} className="ml-0.5 hover:text-fg">
                  <X className="size-3" />
                </button>
              </Chip>
            ) : undefined
          }
        />
        <form onSubmit={submit} className="mb-4 flex flex-wrap items-center gap-2">
          <Input
            list="audit-actions"
            value={draft}
            onChange={(e) => setFilter((f) => ({ ...f, draft: e.target.value }))}
            placeholder="Action, e.g. admin.role_granted"
            aria-label="Filter by action (exact name)"
            maxLength={80}
            className="h-10 max-w-sm flex-1"
          />
          <datalist id="audit-actions">
            {KNOWN_ACTIONS.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          <Button type="submit" size="md" variant="primary" icon={<Filter className="size-4" />}>
            Filter
          </Button>
          {action && (
            <Button type="button" variant="ghost" onClick={() => applyAction(undefined)}>
              Show all
            </Button>
          )}
          <span className="w-full text-[12px] text-fg-faint">Matches the exact action name. Tip: click an action chip to filter by it.</span>
        </form>
        {q.error ? (
          <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <DataTable
            columns={cols}
            data={rows}
            loading={q.isLoading}
            onRowClick={setOpen}
            hasMore={q.hasNextPage}
            onLoadMore={() => void q.fetchNextPage()}
            loadingMore={q.isFetchingNextPage}
            emptyTitle={action ? 'No entries with this action yet' : 'The log starts here'}
            emptyText={action ? 'Try another action name, or show all.' : 'Staff and system actions are recorded as they happen.'}
          />
        )}
      </Tile>

      <Sheet open={open !== null} onOpenChange={(v) => !v && setOpen(null)} title={open ? actionLabel(open.action) : ''} description={open ? `Entry #${open.id}` : undefined}>
        {open && <EntryDetail e={open} />}
      </Sheet>
    </div>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-edge py-2 text-[13px] last:border-0">
      <span className="shrink-0 text-fg-soft">{k}</span>
      <span className="min-w-0 break-all text-right">{children}</span>
    </div>
  );
}

function EntryDetail({ e }: { e: AuditEntry }) {
  return (
    <div className="flex flex-col gap-5">
      <section>
        <Row k="Action">
          <span className="inline-flex flex-col items-end gap-1">
            <ActionChip action={e.action} />
            <code className="font-mono text-[12px] text-fg-faint">{e.action}</code>
          </span>
        </Row>
        <Row k="When">
          {dayTime(e.createdAt)} <span className="text-fg-faint">· {ago(e.createdAt)}</span>
        </Row>
        <Row k="Exact time">
          <span className="font-mono text-[12px]">{e.createdAt}</span>
        </Row>
        <Row k="Actor type">{e.actorType}</Row>
        <Row k="Actor">
          <span className="select-all font-mono text-[12px]">{e.actorUserId ?? '—'}</span>
        </Row>
        <Row k="Target type">{e.targetType ?? '—'}</Row>
        <Row k="Target">
          <span className="select-all font-mono text-[12px]">{e.targetId ?? '—'}</span>
        </Row>
      </section>
      <section>
        <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-fg-faint">Recorded details</h4>
        <pre className="glass max-h-[50vh] overflow-auto whitespace-pre-wrap break-all rounded-ctl p-3 font-mono text-[12px] leading-relaxed">{metadataText(e.metadata)}</pre>
      </section>
    </div>
  );
}
