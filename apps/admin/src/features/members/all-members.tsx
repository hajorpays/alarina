'use client';

import type { AdminAccountStatus, AdminMemberListRow } from '@alarina/shared';
import { Users } from 'lucide-react';
import { useMemo } from 'react';
import { Button, Chip } from '@/components/ui/controls';
import { ErrorNote, Skeleton } from '@/components/ui/data';
import { Tile } from '@/components/ui/tile';
import { Stagger } from '@/motion/stagger';
import { AuditNote } from './bits';
import { ACCOUNT_STATUS } from './logic';
import { useQuietPages } from './quiet';
import { Row } from './results';

/**
 * The super-admin member list (ADR 0062 amendments): full rows, newest first, 50 a page, staff
 * and the App Review demo world left out. Every page is audited; opening a row goes through the
 * normal (audited) account view.
 */
export function AllMembers({ status, onOpen }: { status: AdminAccountStatus | null; onOpen: (id: string) => void }) {
  const path = `/admin/users/list${status ? `?status=${status}` : ''}`;
  const list = useQuietPages<AdminMemberListRow>(path);
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);

  if (list.isPending) {
    return (
      <div className="flex flex-col gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[62px] rounded-tile" />
        ))}
      </div>
    );
  }
  if (list.error) return <ErrorNote error={list.error} onRetry={() => void list.refetch()} />;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="flex items-center gap-2 text-[13px] font-semibold text-fg-soft">
          <Users className="size-4" />
          All members{status ? ` · ${ACCOUNT_STATUS[status].label}` : ''} · newest first
          <Chip tone="accent">Super admin only</Chip>
        </span>
        <AuditNote>Each page you load is recorded in the audit log.</AuditNote>
      </div>

      {items.length === 0 ? (
        <Tile className="text-center">
          <p className="text-[15px] font-semibold">Ready when members arrive</p>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-fg-soft">
            {status ? 'Try another status in Filters.' : 'New accounts will appear here, newest first.'}
          </p>
        </Tile>
      ) : (
        <Stagger className="flex flex-col gap-2">
          {items.map((m) => (
            <div key={m.id} data-stagger>
              <Row m={m} onOpen={(row) => onOpen(row.id)} />
            </div>
          ))}
        </Stagger>
      )}

      {list.hasNextPage && (
        <div className="mt-2 flex justify-center">
          <Button size="sm" onClick={() => void list.fetchNextPage()} busy={list.isFetchingNextPage}>
            Load 50 more
          </Button>
        </div>
      )}
    </div>
  );
}
