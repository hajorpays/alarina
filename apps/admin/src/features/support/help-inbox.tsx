'use client';

import { Bot, MessagesSquare } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { HELP_TOPICS, type HelpAdminSummary, type HelpStatus } from '@alarina/shared';
import { useApi } from '@/lib/query';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { ago } from '@/lib/format';
import { Chip } from '@/components/ui/controls';
import { Empty, ErrorNote, Skeleton, useNow } from '@/components/ui/data';
import { Segmented } from '@/components/ui/tabs';
import { Sheet } from '@/components/ui/sheet';
import { Tile, TileHead } from '@/components/ui/tile';
import { HelpThread } from './help-thread';
import { useMediaQuery, useSeenThreads } from './hooks';
import { HELP_STATUS_CHIP, isUnread, staffMessage, waitTone } from './logic';

const FILTERS = [
  { value: 'OPEN', label: 'Waiting' },
  { value: 'ANSWERED', label: 'Replied' },
  { value: 'CLOSED', label: 'Closed' },
] as const satisfies readonly { value: HelpStatus; label: string }[];

const EMPTY_COPY: Record<HelpStatus, { title: string; text: string }> = {
  OPEN: { title: 'Everyone has an answer', text: 'New messages from members land here, oldest first.' },
  ANSWERED: { title: 'All caught up', text: 'Threads you’ve replied to wait here for the member.' },
  CLOSED: { title: 'A clean slate', text: 'Closed threads rest here until they’re cleared after 180 days.' },
};

export function helpListPath(status: HelpStatus): string {
  return `/admin/help?status=${status}`;
}

/** The help inbox: thread list on the left, the conversation on the right (a sheet on narrow screens). */
export function HelpInbox() {
  const wide = useMediaQuery('(min-width: 1024px)');
  const [status, setStatus] = useState<HelpStatus>('OPEN');
  const [selected, setSelected] = useState<string | null>(null);
  const { seen, markSeen } = useSeenThreads();
  const list = useApi<HelpAdminSummary[]>(helpListPath(status));
  const now = useNow();
  const items = list.data ?? [];

  return (
    <div className={cn('grid gap-4', wide && 'grid-cols-[minmax(300px,380px)_minmax(0,1fr)]')}>
      <Tile className="flex max-h-[calc(100dvh-260px)] min-h-[420px] flex-col">
        <TileHead
          title="Help inbox"
          sub="First names only · oldest waiting first"
          right={<MessagesSquare className="size-5 text-fg-faint" />}
        />
        <Segmented
          label="Thread status"
          size="sm"
          options={FILTERS.map((f) => ({ ...f, count: f.value === status && list.data ? list.data.length : undefined }))}
          value={status}
          onChange={(v) => setStatus(v)}
          className="mb-3 self-start"
        />
        <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
          {list.isLoading ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-[74px]" />
              ))}
            </div>
          ) : list.error ? (
            <ErrorNote error={new Error(staffMessage(list.error))} onRetry={() => void list.refetch()} />
          ) : !items.length ? (
            <Empty title={EMPTY_COPY[status].title}>{EMPTY_COPY[status].text}</Empty>
          ) : (
            <ul className="flex flex-col gap-1">
              {items.map((t) => (
                <ThreadRow
                  key={t.id}
                  t={t}
                  now={now}
                  active={t.id === selected}
                  unread={isUnread(t, seen)}
                  onOpen={() => setSelected(t.id)}
                />
              ))}
            </ul>
          )}
        </div>
        {items.length >= 100 && <p className="mt-2 text-center text-[11.5px] text-fg-faint">Showing the first 100 threads.</p>}
      </Tile>

      {wide ? (
        <Tile className="flex max-h-[calc(100dvh-260px)] min-h-[420px] flex-col">
          {selected ? (
            <HelpThread key={selected} id={selected} onSeen={markSeen} />
          ) : (
            <div className="grid flex-1 place-items-center">
              <Empty title="Pick a conversation">Members hear back from “MyAlárinà team”, never a name.</Empty>
            </div>
          )}
        </Tile>
      ) : (
        <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)} title="Conversation" description="Members see replies from “MyAlárinà team”.">
          {selected && (
            <div className="flex h-[calc(100dvh-170px)] flex-col">
              <HelpThread key={selected} id={selected} onSeen={markSeen} />
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}

function ThreadRow({
  t,
  now,
  active,
  unread,
  onOpen,
}: {
  t: HelpAdminSummary;
  now: number;
  active: boolean;
  unread: boolean;
  onOpen: () => void;
}) {
  const calm = useCalm();
  const chip = HELP_STATUS_CHIP[t.status];
  const tone = waitTone(t.status, t.lastMessageAt, now);
  return (
    <li>
      <button
        onClick={onOpen}
        aria-current={active ? 'true' : undefined}
        className={cn(
          'group relative w-full rounded-card px-3 py-2.5 text-left transition-colors',
          !active && 'hover:bg-[var(--glass-hover)]',
          active && calm && 'bg-[var(--glass-hover)]',
        )}
      >
        {active && !calm && (
          <motion.span
            layoutId="support-thread-active"
            className="absolute inset-0 rounded-card bg-[var(--glass-hover)] ring-1 ring-edge"
            transition={{ type: 'spring', stiffness: 480, damping: 38 }}
          />
        )}
        <span className="relative flex items-start gap-2.5">
          <span className="mt-1.5 flex size-2 shrink-0 items-center justify-center" aria-hidden={!unread}>
            {unread && (
              <motion.span
                initial={calm ? false : { scale: 0 }}
                animate={{ scale: 1 }}
                className="size-2 rounded-full bg-accent"
              />
            )}
            {unread && <span className="sr-only">Unread</span>}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-2">
              <span className={cn('truncate text-[14px]', unread ? 'font-bold' : 'font-semibold')}>{t.memberName ?? 'Member'}</span>
              <span
                className={cn(
                  'shrink-0 text-[11.5px] tabular-nums',
                  tone === 'bad' ? 'font-semibold text-bad' : tone === 'warn' ? 'font-semibold text-warn' : 'text-fg-faint',
                )}
                title={tone === 'neutral' ? undefined : 'Waiting a while'}
              >
                {ago(t.lastMessageAt)}
              </span>
            </span>
            <span className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-fg-soft">
              {t.via === 'COMPANION' && <Bot className="size-3 shrink-0" aria-label="Via companion" />}
              {HELP_TOPICS[t.topic]}
            </span>
            <span className="mt-1 line-clamp-2 text-[12.5px] text-fg-faint">{t.preview}</span>
            <span className="mt-1.5 flex items-center gap-1.5">
              <Chip tone={chip.tone} className="h-5 px-2 text-[10.5px]">
                {chip.label}
              </Chip>
              <span className="text-[11px] text-fg-faint">
                {t.messages} message{t.messages === 1 ? '' : 's'}
              </span>
            </span>
          </span>
        </span>
      </button>
    </li>
  );
}
