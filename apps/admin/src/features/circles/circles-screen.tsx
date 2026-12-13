'use client';

import type { AdminCircleRow } from '@alarina/shared';
import { Link2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Page } from '@/components/shell/page';
import { Chip } from '@/components/ui/controls';
import { ErrorNote } from '@/components/ui/data';
import { columns, DataTable } from '@/components/ui/table';
import { Segmented } from '@/components/ui/tabs';
import { Tile, TileHead } from '@/components/ui/tile';
import { ago, dayTime, shortId } from '@/lib/format';
import { AuditNote } from '../members/bits';
import { useQuietPages } from '../members/quiet';
import { CircleSheet } from './circle-sheet';
import { CIRCLE_STATE, circleName, listPath, summarise, type StateFilter } from './logic';
import { CirclesSummary } from './summary';

const col = columns<AdminCircleRow>();
const COLS = col.columns([
  col.accessor('name', {
    header: 'Circle',
    cell: (c) => {
      const name = circleName(c.row.original);
      return (
        <div className="min-w-0">
          {name ? <span className="font-semibold">{name}</span> : <span className="italic text-fg-soft">Named after its coordinator</span>}
          <div className="font-mono text-[11.5px] text-fg-faint">{shortId(c.row.original.id)}</div>
        </div>
      );
    },
  }),
  col.accessor('state', {
    header: 'State',
    cell: (c) => {
      const s = CIRCLE_STATE[c.getValue()];
      return (
        <Chip tone={s.tone} dot>
          {s.label}
        </Chip>
      );
    },
  }),
  col.accessor('memberCount', { header: 'Members', cell: (c) => <span className="tabular-nums font-semibold">{c.getValue()}</span> }),
  col.accessor('sisterCircleActive', {
    header: 'Sister',
    cell: (c) =>
      c.getValue() ? (
        <Chip tone="accent">
          <Link2 className="size-3" />
          Running
        </Chip>
      ) : (
        <span className="text-fg-faint">—</span>
      ),
  }),
  col.accessor('openJoinRequests', {
    header: 'Join requests',
    cell: (c) => (c.getValue() ? <Chip tone="warn">{c.getValue()} waiting</Chip> : <span className="text-fg-faint">0</span>),
  }),
  col.accessor('activePasses', { header: 'Passes', cell: (c) => <span className="tabular-nums">{c.getValue()}</span> }),
  col.accessor('createdAt', { header: 'Created', cell: (c) => <span title={dayTime(c.getValue())}>{ago(c.getValue())}</span> }),
]);

const FILTERS: { value: StateFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'FORMING', label: 'Forming' },
  { value: 'OPEN', label: 'Open' },
  { value: 'LISTED', label: 'Listed' },
];

/** Circles (ADR 0062): counts and states, never who's in them unless the role may see ids. */
export function CirclesScreen() {
  const [filter, setFilter] = useState<StateFilter>('ALL');
  const [selected, setSelected] = useState<AdminCircleRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const list = useQuietPages<AdminCircleRow>(listPath(filter));
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const s = useMemo(() => summarise(items), [items]);
  const more = !!list.hasNextPage;
  const ready = !list.isPending && !list.error;
  const plus = more ? '+' : '';

  return (
    <Page
      title="Circles"
      sub="How circles are doing, without exposing who’s in them."
      chips={
        ready ? (
          <>
            <Chip tone="accent" dot>
              {s.total}
              {plus} {filter === 'ALL' ? 'circles' : CIRCLE_STATE[filter].label.toLowerCase()}
            </Chip>
            {filter === 'ALL' && (
              <>
                <Chip tone="ok">{s.byState.OPEN + s.byState.LISTED} open</Chip>
                <Chip>{s.byState.LISTED} listed</Chip>
                <Chip tone={s.byState.FORMING ? 'warn' : 'neutral'}>{s.byState.FORMING} forming</Chip>
              </>
            )}
            {s.openJoinRequests > 0 && <Chip tone="warn">{s.openJoinRequests} join requests waiting</Chip>}
          </>
        ) : (
          <Chip>Counting circles…</Chip>
        )
      }
      actions={<Segmented label="Circle state" options={FILTERS} value={filter} onChange={setFilter} />}
    >
      {list.error ? (
        <ErrorNote error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <CirclesSummary s={s} loading={list.isPending} more={more} filter={filter} onFilter={setFilter} />
      )}

      <Tile className="p-4 sm:p-5">
        <TileHead
          title={filter === 'ALL' ? 'Every circle, newest first' : `${CIRCLE_STATE[filter].label} circles`}
          sub="Open one for its coordinator and counts."
          right={<AuditNote>Lists and opened circles are recorded.</AuditNote>}
        />
        <DataTable
          columns={COLS}
          data={items}
          loading={list.isPending}
          onRowClick={(r) => {
            setSelected(r);
            setSheetOpen(true);
          }}
          emptyTitle={filter === 'ALL' ? 'Circles will gather here' : `${CIRCLE_STATE[filter].label} circles will show here`}
          emptyText="As coordinators start circles with their friends, they appear in this list."
          hasMore={more}
          onLoadMore={() => void list.fetchNextPage()}
          loadingMore={list.isFetchingNextPage}
        />
      </Tile>

      <CircleSheet row={selected} open={sheetOpen} onOpenChange={setSheetOpen} />
    </Page>
  );
}
