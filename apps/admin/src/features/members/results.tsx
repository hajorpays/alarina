'use client';

import type { AdminMemberRow } from '@alarina/shared';
import { ChevronRight } from 'lucide-react';
import { Button, Chip } from '@/components/ui/controls';
import { ErrorNote, Skeleton } from '@/components/ui/data';
import { Tile } from '@/components/ui/tile';
import { day, shortId } from '@/lib/format';
import { AuditNote } from './bits';
import { ACCOUNT_STATUS, MATCHMAKING_STATUS, roleChips, VERIFICATION } from './logic';

export function Row({ m, onOpen }: { m: AdminMemberRow; onOpen: (m: AdminMemberRow) => void }) {
  const status = ACCOUNT_STATUS[m.status];
  const v = VERIFICATION[m.verificationStatus];
  const mm = MATCHMAKING_STATUS[m.matchmakingStatus];
  const open = () => onOpen(m);
  return (
    <Tile
      layoutId={`member-${m.id}`}
      interactive
      role="button"
      tabIndex={0}
      aria-label={`Open ${m.firstName ?? 'account'} ${shortId(m.id)}`}
      onClick={open}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open())}
      className="grid items-center gap-x-4 gap-y-2 p-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)_auto_auto]"
    >
      <div className="min-w-0">
        <div className="truncate text-[15px] font-semibold">{m.firstName ?? 'No first name yet'}</div>
        <div className="truncate text-[12.5px] text-fg-soft">
          {m.email ?? m.emailMasked ?? 'No email'} · <span className="font-mono">{shortId(m.id)}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone={status.tone} dot>
          {status.label}
        </Chip>
        <Chip tone={v.tone}>{v.label}</Chip>
        <Chip tone={mm.tone}>{mm.label}</Chip>
        {roleChips(m.roles).map((r) => (
          <Chip key={r.role} tone={r.staff ? 'accent' : 'neutral'}>
            {r.label}
          </Chip>
        ))}
      </div>
      <span className="text-[12.5px] text-fg-faint">Joined {day(m.createdAt)}</span>
      <ChevronRight className="hidden size-4 text-fg-faint sm:block" />
    </Tile>
  );
}

export function Results({
  items,
  loading,
  error,
  retry,
  onOpen,
  hasMore,
  loadMore,
  loadingMore,
  staffList,
}: {
  items: AdminMemberRow[];
  loading: boolean;
  error: unknown;
  retry: () => void;
  onOpen: (m: AdminMemberRow) => void;
  hasMore: boolean;
  loadMore: () => void;
  loadingMore: boolean;
  staffList: boolean;
}) {
  if (loading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-[74px] rounded-tile" />
      </div>
    );
  }
  if (error) return <ErrorNote error={error} onRetry={retry} />;
  if (!items.length) {
    return (
      <Tile className="text-center">
        <p className="text-[15px] font-semibold">Let’s try that another way</p>
        <p className="mx-auto mt-1 max-w-md text-[13px] text-fg-soft">
          {staffList
            ? 'Try a different role or status.'
            : 'Check the spelling of the email, or use the member ID from the ticket.'}
        </p>
        <AuditNote className="mt-3">The search itself is recorded, without what you typed.</AuditNote>
      </Tile>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="text-[13px] font-semibold text-fg-soft">
          {items.length} {items.length === 1 ? 'account' : 'accounts'} found
        </span>
        <AuditNote>This search is recorded in the audit log, without what you typed.</AuditNote>
      </div>
      {items.map((m) => (
        <Row key={m.id} m={m} onOpen={onOpen} />
      ))}
      {hasMore && (
        <div className="mt-2 flex justify-center">
          <Button size="sm" onClick={loadMore} busy={loadingMore}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
