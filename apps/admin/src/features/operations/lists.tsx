'use client';

import { useState } from 'react';
import {
  ADMIN_PASS_STATES,
  type AdminFriendSetupRow,
  type AdminInvitationList,
  type AdminInvitationRow,
  type AdminPassRow,
  type AdminPassState,
  type InvitationStatus,
} from '@alarina/shared';
import { ago, dayTime, shortId } from '@/lib/format';
import { useApiPages } from '@/lib/query';
import { Chip } from '@/components/ui/controls';
import { CountUp, ErrorNote } from '@/components/ui/data';
import { columns, DataTable } from '@/components/ui/table';
import { Segmented } from '@/components/ui/tabs';
import { Tile, TileHead, type TileTone } from '@/components/ui/tile';
import { Stagger } from '@/motion/stagger';
import { INVITATION_CHANNEL, INVITATION_STATUS, PASS_STATE, SETUP_STATE } from './logic';

const When = ({ iso }: { iso: string | null }) => <span title={iso ? dayTime(iso) : undefined}>{ago(iso)}</span>;
const Id = ({ id }: { id: string }) => <span className="font-mono text-[12px] text-fg-soft">{shortId(id)}</span>;

const inv = columns<AdminInvitationRow>();
const INV_COLS = inv.columns([
  inv.accessor('id', { header: 'Ref', cell: (c) => <Id id={c.getValue()} />, enableSorting: false }),
  inv.accessor('channel', { header: 'Sent by', cell: (c) => INVITATION_CHANNEL[c.getValue()] ?? c.getValue() }),
  inv.accessor('status', {
    header: 'Status',
    cell: (c) => {
      const s = INVITATION_STATUS[c.getValue()];
      return <Chip tone={s.tone}>{s.label}</Chip>;
    },
  }),
  inv.accessor('createdAt', { header: 'Sent', cell: (c) => <When iso={c.getValue()} /> }),
  inv.accessor('expiresAt', { header: 'Expires', cell: (c) => <When iso={c.getValue()} /> }),
]);

const fs = columns<AdminFriendSetupRow>();
const SETUP_COLS = fs.columns([
  fs.accessor('id', { header: 'Ref', cell: (c) => <Id id={c.getValue()} />, enableSorting: false }),
  fs.accessor('state', {
    header: 'State',
    cell: (c) => {
      const s = SETUP_STATE[c.getValue()];
      return <Chip tone={s.tone}>{s.label}</Chip>;
    },
  }),
  fs.accessor('createdAt', { header: 'Made', cell: (c) => <When iso={c.getValue()} /> }),
  fs.accessor('expiresAt', { header: 'Ends', cell: (c) => <When iso={c.getValue()} /> }),
]);

const ps = columns<AdminPassRow>();
const PASS_COLS = ps.columns([
  ps.accessor('id', { header: 'Ref', cell: (c) => <Id id={c.getValue()} />, enableSorting: false }),
  ps.accessor('circleId', { header: 'Circle', cell: (c) => <Id id={c.getValue()} />, enableSorting: false }),
  ps.accessor('state', {
    header: 'State',
    cell: (c) => {
      const s = PASS_STATE[c.getValue()];
      return <Chip tone={s.tone}>{s.label}</Chip>;
    },
  }),
  ps.accessor('startsAt', { header: 'Starts', cell: (c) => <When iso={c.getValue()} /> }),
  ps.accessor('endsAt', { header: 'Ends', cell: (c) => <When iso={c.getValue()} /> }),
]);

const COUNT_TILES: { status: InvitationStatus; label: string; tone: TileTone }[] = [
  { status: 'PENDING', label: 'Waiting for a yes', tone: 'sand' },
  { status: 'ACCEPTED', label: 'Accepted', tone: 'mint' },
  { status: 'DECLINED', label: 'Declined', tone: 'glass' },
  { status: 'EXPIRED', label: 'Expired', tone: 'glass' },
];

type View = 'invitations' | 'setups' | 'passes';
type PassFilter = 'ALL' | AdminPassState;

/** Invitations, friend set-ups and passes (ADR 0062): ids, states and dates only. */
export function InvitationsSetupsPasses() {
  const [view, setView] = useState<View>('invitations');
  return (
    <div className="flex flex-col gap-4">
      <Segmented
        label="Which list"
        value={view}
        onChange={setView}
        options={[
          { value: 'invitations', label: 'Invitations' },
          { value: 'setups', label: 'Friend set-ups' },
          { value: 'passes', label: 'Passes' },
        ]}
        className="self-start"
      />
      {view === 'invitations' ? <Invitations /> : view === 'setups' ? <Setups /> : <Passes />}
    </div>
  );
}

function Invitations() {
  const q = useApiPages<AdminInvitationRow>('/admin/invitations?limit=50');
  // Every page carries the all-time counts; the first page's are enough.
  const counts = (q.data?.pages[0] as AdminInvitationList | undefined)?.statusCounts;
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {COUNT_TILES.map((t) => (
          <Tile key={t.status} tone={t.tone}>
            <div className="text-[12.5px] font-medium opacity-75">{t.label}</div>
            <CountUp value={counts ? counts[t.status] : null} className="mt-1 block font-display text-[36px] font-bold leading-none tracking-tight" />
            <div className="mt-1.5 text-[12px] opacity-65">All time</div>
          </Tile>
        ))}
      </Stagger>
      <Tile>
        <TileHead title="Latest invitations" sub="No names or contact details" />
        {q.error ? (
          <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <DataTable
            columns={INV_COLS}
            data={rows}
            loading={q.isLoading}
            hasMore={q.hasNextPage}
            onLoadMore={() => void q.fetchNextPage()}
            loadingMore={q.isFetchingNextPage}
            emptyTitle="Invitations show up here"
            emptyText="As friends invite friends, they appear here."
          />
        )}
      </Tile>
    </>
  );
}

function Setups() {
  const q = useApiPages<AdminFriendSetupRow>('/admin/friend-setups?limit=50');
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Tile>
      <TileHead title="Friend set-ups" sub="Profiles a coordinator set up for a friend. No names, emails or photos." />
      {q.error ? (
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <DataTable
          columns={SETUP_COLS}
          data={rows}
          loading={q.isLoading}
          hasMore={q.hasNextPage}
          onLoadMore={() => void q.fetchNextPage()}
          loadingMore={q.isFetchingNextPage}
          emptyTitle="Set-ups show up here"
          emptyText="When a coordinator sets up a friend’s profile, it appears here."
        />
      )}
    </Tile>
  );
}

function Passes() {
  const [filter, setFilter] = useState<PassFilter>('ALL');
  const q = useApiPages<AdminPassRow>(`/admin/passes?limit=50${filter === 'ALL' ? '' : `&state=${filter}`}`);
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Tile>
      <TileHead
        title="Circle passes"
        sub="Never who holds one"
        right={
          <Segmented
            size="sm"
            label="Pass state"
            value={filter}
            onChange={setFilter}
            options={[{ value: 'ALL' as PassFilter, label: 'All' }, ...ADMIN_PASS_STATES.map((s) => ({ value: s as PassFilter, label: PASS_STATE[s].label }))]}
          />
        }
      />
      {q.error ? (
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <DataTable
          columns={PASS_COLS}
          data={rows}
          loading={q.isLoading}
          hasMore={q.hasNextPage}
          onLoadMore={() => void q.fetchNextPage()}
          loadingMore={q.isFetchingNextPage}
          emptyTitle="Passes show up here"
          emptyText="When a coordinator offers a friend a pass, it appears here."
        />
      )}
    </Tile>
  );
}
