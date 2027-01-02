'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ArrowUp, Bot, CheckCheck, Lock, RotateCcw, ShieldAlert, UserRound } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { HELP_TOPICS, MAX_HELP_MESSAGE, type HelpAdminThread, type HelpMessageView } from '@alarina/shared';
import { useApi, useApiAction } from '@/lib/query';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { ago, dayTime } from '@/lib/format';
import { Button, Chip } from '@/components/ui/controls';
import { ErrorNote, Skeleton } from '@/components/ui/data';
import { canSend, HELP_STATUS_CHIP, remaining, staffMessage } from './logic';

// Each read of a thread is audited, so poll once a minute while it is open and visible.
const POLL_MS = 60_000;

/** One help conversation: the member's messages and the team's replies, with a composer. */
export function HelpThread({ id, onSeen }: { id: string; onSeen?: (id: string, lastMessageAt: string) => void }) {
  const path = `/admin/help/${id}`;
  // Polls while the tab is visible so a member's new message appears without a refresh.
  const q = useApi<HelpAdminThread>(path, { refetchInterval: POLL_MS });
  const t = q.data;

  useEffect(() => {
    if (t) onSeen?.(t.id, t.lastMessageAt);
  }, [t, onSeen]);

  if (q.isLoading) {
    return (
      <div className="flex flex-col gap-3 p-1">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-16 w-3/4" />
        <Skeleton className="ml-auto h-16 w-2/3" />
        <Skeleton className="h-24" />
      </div>
    );
  }
  if (q.error || !t) return <ErrorNote error={new Error(staffMessage(q.error))} onRetry={() => void q.refetch()} />;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <ThreadHead t={t} />
      {t.topic === 'SAFETY' && (
        <div className="flex items-start gap-2.5 rounded-ctl bg-[var(--glass)] p-3 text-[12.5px] text-fg-soft">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warn" />
          <span>If someone made them feel unsafe, ask them to use Report on that person so Safety Review can act. Help isn’t a safety console.</span>
        </div>
      )}
      <Messages messages={t.thread} memberName={t.memberName} />
      <Composer t={t} path={path} />
    </div>
  );
}

function ThreadHead({ t }: { t: HelpAdminThread }) {
  const chip = HELP_STATUS_CHIP[t.status];
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="truncate font-display text-[20px] font-bold tracking-tight">{t.memberName ?? 'Member'}</h2>
        <p className="mt-0.5 text-[12.5px] text-fg-soft">
          {HELP_TOPICS[t.topic]} · started {ago(t.createdAt)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {t.via === 'COMPANION' && (
          <Chip tone="accent">
            <Bot className="size-3" /> Via companion
          </Chip>
        )}
        <Chip tone={chip.tone} dot>
          {chip.label}
        </Chip>
      </div>
    </div>
  );
}

function Messages({ messages, memberName }: { messages: HelpMessageView[]; memberName: string | null }) {
  const calm = useCalm();
  const end = useRef<HTMLDivElement>(null);
  const count = messages.length;
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'end' });
  }, [count, calm]);

  return (
    <div className="-mx-1 min-h-[180px] flex-1 overflow-y-auto px-1" aria-live="polite">
      <div className="flex flex-col gap-2.5 py-1">
        {/* initial={false}: what is already there shows at once; only new replies animate in. */}
        <AnimatePresence initial={false}>
          {messages.map((m) => (
            <motion.div
              key={m.id}
              layout={!calm}
              initial={calm ? false : { opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className={cn('flex max-w-[82%] flex-col gap-1', m.fromTeam ? 'items-end self-end' : 'items-start self-start')}
            >
              <span className="flex items-center gap-1 px-1 text-[11px] font-semibold text-fg-faint">
                {m.fromTeam ? <CheckCheck className="size-3" /> : <UserRound className="size-3" />}
                {m.fromTeam ? 'MyAlárinà team' : (memberName ?? 'Member')}
              </span>
              <div
                className={cn(
                  'whitespace-pre-wrap break-words px-3.5 py-2.5 text-[13.5px] leading-relaxed',
                  m.fromTeam ? 'rounded-[18px] rounded-br-md bg-accent text-accent-fg' : 'glass rounded-[18px] rounded-bl-md',
                )}
              >
                {m.text}
              </div>
              <time dateTime={m.sentAt} title={dayTime(m.sentAt)} className="px-1 text-[10.5px] text-fg-faint">
                {ago(m.sentAt)}
              </time>
            </motion.div>
          ))}
        </AnimatePresence>
        <div ref={end} />
      </div>
    </div>
  );
}

function Composer({ t, path }: { t: HelpAdminThread; path: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const reply = useApiAction<{ message: string }, HelpAdminThread>('POST', `${path}/reply`, ['/admin/help']);
  const close = useApiAction<undefined, HelpAdminThread>('POST', `${path}/close`, ['/admin/help']);
  const reopen = useApiAction<undefined, HelpAdminThread>('POST', `${path}/reopen`, ['/admin/help']);
  const left = remaining(text, MAX_HELP_MESSAGE);
  const ok = canSend(text, MAX_HELP_MESSAGE);
  const closed = t.status === 'CLOSED';

  function send() {
    if (!ok || reply.isPending) return;
    reply.mutate(
      { message: text },
      {
        onSuccess: (res) => {
          qc.setQueryData([path], res);
          setText('');
          toast.success('Reply sent');
        },
        onError: (e) => toast.error(staffMessage(e)),
      },
    );
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send();
    }
  }

  function setStatus(next: 'close' | 'reopen') {
    const action = next === 'close' ? close : reopen;
    action.mutate(undefined, {
      onSuccess: (res) => {
        qc.setQueryData([path], res);
        toast.success(next === 'close' ? 'Thread closed' : 'Thread reopened');
      },
      onError: (e) => toast.error(staffMessage(e)),
    });
  }

  return (
    <div className="flex flex-col gap-2 border-t border-edge pt-3">
      <div className="glass rounded-card p-2 focus-within:ring-2 focus-within:ring-accent">
        <label htmlFor={`reply-${t.id}`} className="sr-only">
          Reply
        </label>
        <textarea
          id={`reply-${t.id}`}
          rows={3}
          value={text}
          maxLength={MAX_HELP_MESSAGE}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder={closed ? 'Replying reopens the conversation…' : 'Write a kind, clear reply…'}
          className="block w-full resize-none bg-transparent px-2 py-1.5 text-[13.5px] text-fg placeholder:text-fg-faint focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="inline-flex items-center gap-1.5 text-[11.5px] text-fg-faint">
            <Lock className="size-3" />
            Members see this from “MyAlárinà team”
          </span>
          <div className="flex items-center gap-2">
            <span className={cn('text-[11.5px] tabular-nums', left < 100 ? 'text-warn' : 'text-fg-faint')} aria-live="polite">
              {left.toLocaleString('en-NG')}
            </span>
            <Button size="sm" variant="primary" busy={reply.isPending} disabled={!ok} onClick={send} icon={<ArrowUp className="size-4" />}>
              Send
            </Button>
          </div>
        </div>
      </div>
      {reply.error ? <ErrorNote error={new Error(staffMessage(reply.error))} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11.5px] text-fg-faint"><span className="max-md:hidden">Ctrl + Enter to send</span></span>
        {closed ? (
          <Button size="sm" variant="ghost" busy={reopen.isPending} onClick={() => setStatus('reopen')} icon={<RotateCcw className="size-3.5" />}>
            Reopen
          </Button>
        ) : (
          <Button size="sm" variant="ghost" busy={close.isPending} onClick={() => setStatus('close')} icon={<CheckCheck className="size-3.5" />}>
            Close thread
          </Button>
        )}
      </div>
    </div>
  );
}
