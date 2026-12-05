'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { ConversationSummary } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card, PageTitle } from '@/components/ui';
import { AdireAvatar, EmptyChat } from '@/components/art';
import { ChevronRight } from '@/components/icons';
import { FormError, UsageNote } from '@/components/form';
import { useRealtime } from '@/lib/realtime';
import { ListSkeleton } from '@/components/skeleton';

/** Conversations with people you were introduced to. Only the two of you can read them. */
export function MessagesView() {
  const router = useRouter();
  const [items, setItems] = useState<ConversationSummary[]>();
  const [error, setError] = useState<string>();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const { socket } = useRealtime();
  const [online, setOnline] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    try {
      setItems(await api<ConversationSummary[]>('/conversations'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/messages');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => void load();
    const onPresence = (e: { conversationId: string; online: boolean }) =>
      setOnline((o) => ({ ...o, [e.conversationId]: e.online }));
    socket.on('message:new', refresh);
    socket.on('conversation:changed', refresh);
    socket.on('presence', onPresence);
    socket.on('connect', refresh);
    return () => {
      socket.off('message:new', refresh);
      socket.off('conversation:changed', refresh);
      socket.off('presence', onPresence);
      socket.off('connect', refresh);
    };
  }, [socket, load]);

  async function endAll() {
    setBusy(true);
    setError(undefined);
    try {
      await api('/conversations/close-all', { method: 'POST' });
      setConfirm(false);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const open = items?.filter((c) => c.state === 'OPEN') ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageTitle eyebrow="Chats" title="Messages" />
      <FormError message={error} />

      {!items ? (
        !error && <ListSkeleton title={false} />
      ) : items.length === 0 ? (
        <Card className="flex flex-col items-center py-10 text-center">
          <EmptyChat className="w-40" />
          <h2 className="mt-5 font-display text-2xl text-ink">No conversations yet</h2>
          <p className="mt-2 max-w-sm text-subheadline text-ink-soft">
            When you both say yes to an introduction, you can gist here.
          </p>
          <Link href="/introductions" className="mt-5 text-subheadline font-semibold text-clay">
            See your introductions
          </Link>
        </Card>
      ) : (
        <ul className="divide-y divide-ink/[0.06] overflow-hidden rounded-[24px] glass">
          {items.map((c) => (
            <li key={c.id}>
              <Link
                href={`/messages/${c.id}`}
                className="flex items-center gap-4 px-4 py-3.5 hover:bg-sand/50"
              >
                <span className="relative">
                  <AdireAvatar seed={c.introductionId ?? c.id} initial={c.name?.[0]} size={54} />
                  {c.state === 'OPEN' && online[c.id] && (
                    <>
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0.5 right-0.5 size-3.5 rounded-full bg-sage ring-2 ring-white"
                      />
                      <span className="sr-only">online now</span>
                    </>
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={`truncate text-body text-ink ${c.unread > 0 ? 'font-bold' : 'font-semibold'}`}
                  >
                    {c.name ?? 'Conversation'}
                  </p>
                  <p
                    className={`truncate text-subheadline ${c.unread > 0 ? 'font-semibold text-ink' : 'text-ink-soft'}`}
                  >
                    {c.stateMessage ??
                      (c.lastMessageAt
                        ? `Last message ${formatDate(c.lastMessageAt)}`
                        : 'Say hello 👋')}
                  </p>
                </div>
                {c.unread > 0 ? (
                  <span className="flex min-w-6 items-center justify-center rounded-full bg-coral px-2 py-0.5 text-footnote font-bold text-snow">
                    {c.unread}
                    <span className="sr-only"> unread</span>
                  </span>
                ) : (
                  <ChevronRight size={18} className="text-ink-soft/60" />
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {open.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">Need a break?</h2>
          <p className="mt-1 text-subheadline text-ink-soft">
            You can end every conversation at once. The other person just sees that the conversation
            has ended.
          </p>
          {confirm ? (
            <div className="mt-4 flex flex-wrap gap-3">
              <Button busy={busy} onClick={() => void endAll()}>
                End all {open.length} conversation{open.length === 1 ? '' : 's'}
              </Button>
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button variant="secondary" className="mt-4" onClick={() => setConfirm(true)}>
              End all conversations
            </Button>
          )}
        </Card>
      )}

      <UsageNote>
        Messages are encrypted when stored, and readable only by the two of you. They are not
        end-to-end encrypted. Our safety team sees messages only if one of you reports the other.
      </UsageNote>
    </div>
  );
}
