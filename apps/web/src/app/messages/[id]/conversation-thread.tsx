'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MAX_MESSAGE_LENGTH,
  TYPING_EMIT_MS,
  TYPING_IDLE_MS,
  type ConversationView,
  type MessageView,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { AdireAvatar, EmptyChat } from '@/components/art';
import { SendIcon } from '@/components/icons';
import { FormError, UsageNote } from '@/components/form';
import { ReportForm } from '@/components/report-form';
import { useRealtime } from '@/lib/realtime';
import { ThreadSkeleton } from '@/components/skeleton';

/** Fallback refresh: frequent without a live connection, occasional with one. */
const REFRESH_OFFLINE_MS = 15_000;
const REFRESH_LIVE_MS = 60_000;

/** A private, text-only conversation (ADR 0010). */
export function ConversationThread({ id }: { id: string }) {
  const router = useRouter();
  const [view, setView] = useState<ConversationView>();
  const [older, setOlder] = useState<MessageView[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [loadError, setLoadError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [panel, setPanel] = useState<'none' | 'end' | 'block' | 'report'>('none');
  const bottom = useRef<HTMLDivElement>(null);
  const { socket, connected } = useRealtime();
  const [theyOnline, setTheyOnline] = useState(false);
  const [theyTyping, setTheyTyping] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastTypingSent = useRef(0);
  const path = `/conversations/${encodeURIComponent(id)}`;

  const load = useCallback(async () => {
    try {
      const v = await api<ConversationView>(`${path}/messages`);
      setView(v);
      setOlderCursor((c) => c ?? v.olderCursor);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401)
        router.replace(`/sign-in?next=/messages/${encodeURIComponent(id)}`);
      else setLoadError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [id, path, router]);

  useEffect(() => {
    void load();
  }, [load]);

  // A fallback in case a live signal is missed (or there is no live connection at all).
  useEffect(() => {
    const t = setInterval(
      () => {
        if (document.visibilityState === 'visible') void load();
      },
      connected ? REFRESH_LIVE_MS : REFRESH_OFFLINE_MS,
    );
    return () => clearInterval(t);
  }, [load, connected]);

  // Live signals for this conversation only (ADR 0017). The socket never carries message text.
  useEffect(() => {
    if (!socket) return;
    const mine = (e: { conversationId: string }) => e.conversationId === id;
    const onMessage = (e: { conversationId: string }) => {
      if (!mine(e)) return;
      setTheyTyping(false);
      void load();
    };
    const onChanged = (e: { conversationId: string }) => mine(e) && void load();
    const onPresence = (e: { conversationId: string; online: boolean }) =>
      mine(e) && setTheyOnline(e.online);
    const onTyping = (e: { conversationId: string; typing: boolean }) => {
      if (!mine(e)) return;
      clearTimeout(typingTimer.current);
      setTheyTyping(e.typing);
      if (e.typing) typingTimer.current = setTimeout(() => setTheyTyping(false), TYPING_IDLE_MS);
    };
    const onReconnect = () => void load();
    socket.on('message:new', onMessage);
    socket.on('conversation:changed', onChanged);
    socket.on('presence', onPresence);
    socket.on('typing', onTyping);
    socket.on('connect', onReconnect);
    return () => {
      socket.off('message:new', onMessage);
      socket.off('conversation:changed', onChanged);
      socket.off('presence', onPresence);
      socket.off('typing', onTyping);
      socket.off('connect', onReconnect);
      clearTimeout(typingTimer.current);
    };
  }, [socket, id, load]);

  useEffect(() => {
    if (!connected) setTheyOnline(false);
  }, [connected]);

  function signalTyping(next: string) {
    if (!socket?.connected || !view?.canSend) return;
    const now = Date.now();
    if (next.trim() && now - lastTypingSent.current >= TYPING_EMIT_MS) {
      lastTypingSent.current = now;
      socket.emit('typing', { conversationId: id, typing: true });
    } else if (!next.trim() && lastTypingSent.current) {
      lastTypingSent.current = 0;
      socket.emit('typing', { conversationId: id, typing: false });
    }
  }

  function stopTyping() {
    if (lastTypingSent.current && socket?.connected) {
      socket.emit('typing', { conversationId: id, typing: false });
    }
    lastTypingSent.current = 0;
  }

  const count = view?.messages.length ?? 0;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [count]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  const agree = () =>
    run('agree', async () =>
      setView(await api<ConversationView>(`${path}/agree`, { method: 'POST' })),
    );

  const send = () =>
    run('send', async () => {
      const body = text.trim();
      if (!body) return;
      await api<MessageView>(`${path}/messages`, { method: 'POST', body: { text: body } });
      stopTyping();
      setText('');
      await load();
    });

  const loadOlder = () =>
    run('older', async () => {
      if (!olderCursor) return;
      const v = await api<ConversationView>(
        `${path}/messages?before=${encodeURIComponent(olderCursor)}`,
      );
      setOlder((o) => [...v.messages, ...o]);
      setOlderCursor(v.olderCursor);
    });

  const introAction = (action: 'withdraw' | 'block') =>
    run(action, async () => {
      if (!view) return;
      await api(`/introductions/${view.introductionId}/${action}`, { method: 'POST' });
      setPanel('none');
      await load();
    });

  if (loadError) {
    return (
      <div className="py-8">
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          We couldn&apos;t open this
        </h1>
        <p className="mt-3 text-ink-soft">{loadError}</p>
      </div>
    );
  }
  if (!view) return <ThreadSkeleton />;

  const messages = [...older, ...view.messages];
  const isOpen = view.state === 'OPEN';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <span className="relative">
          <AdireAvatar seed={view.introductionId ?? view.id} initial={view.name?.[0]} size={56} />
          {isOpen && theyOnline && (
            <span
              aria-hidden="true"
              className="absolute bottom-0.5 right-0.5 size-3.5 rounded-full bg-sage ring-2 ring-ivory"
            />
          )}
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-title text-[2.5rem] leading-tight text-ink">
            {view.name ?? 'Conversation'}
          </h1>
          {isOpen && theyOnline ? (
            <p className="text-subheadline font-semibold text-sage">Online now</p>
          ) : (
            view.stateMessage && (
              <p className="text-subheadline text-ink-soft">{view.stateMessage}</p>
            )
          )}
        </div>
      </div>
      {isOpen && theyOnline && view.stateMessage && (
        <p className="-mt-2 text-subheadline text-ink-soft">{view.stateMessage}</p>
      )}
      <FormError message={error} />

      {view.state !== 'UNAVAILABLE' && (
        <Card className="flex flex-col gap-3">
          {olderCursor && (
            <Button
              variant="quiet"
              className="self-center"
              busy={busy === 'older'}
              onClick={() => void loadOlder()}
            >
              Show earlier messages
            </Button>
          )}
          {messages.length === 0 ? (
            <div className="flex flex-col items-center py-6 text-center">
              <EmptyChat className="w-28" />
              <p className="mt-3 text-subheadline text-ink-soft">
                {isOpen ? 'No messages yet. Say hello when you are ready.' : 'No messages.'}
              </p>
            </div>
          ) : (
            <ol className="flex flex-col gap-2" aria-label="Messages">
              {messages.map((m) => (
                <li
                  key={m.id}
                  className={`max-w-[82%] px-4 py-2.5 text-callout leading-snug ${m.mine ? 'self-end rounded-[22px] rounded-br-md bg-coral text-snow' : 'self-start rounded-[22px] rounded-bl-md bg-adire/10 text-ink'}`}
                >
                  <p className="whitespace-pre-wrap break-words">{m.text}</p>
                  <p className={`mt-1 text-caption2 ${m.mine ? 'text-snow/75' : 'text-ink-soft'}`}>
                    <span className="sr-only">{m.mine ? 'You, ' : 'Them, '}</span>
                    {formatDate(m.sentAt)}
                  </p>
                </li>
              ))}
            </ol>
          )}
          {isOpen && theyTyping && (
            <p
              className="flex items-center gap-2 self-start rounded-[22px] rounded-bl-md bg-adire/10 px-4 py-3 text-subheadline text-ink-soft"
              aria-live="polite"
            >
              <span aria-hidden="true" className="flex gap-1">
                <span className="size-1.5 animate-bounce rounded-full bg-ink-soft" />
                <span className="size-1.5 animate-bounce rounded-full bg-ink-soft [animation-delay:120ms]" />
                <span className="size-1.5 animate-bounce rounded-full bg-ink-soft [animation-delay:240ms]" />
              </span>
              <span className="sr-only">{view.name ?? 'They'} is typing…</span>
            </p>
          )}
          <div ref={bottom} />
        </Card>
      )}

      {isOpen && !view.messagingConsented && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">Before you send a message</h2>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-subheadline text-ink">
            <li>Messages are text only and are readable only by the two of you.</li>
            <li>Only they can see when you&apos;re online or typing.</li>
            <li>
              They are encrypted when stored but are not end-to-end encrypted. Our safety team sees
              them only if one of you reports the other.
            </li>
            <li>
              If either of you ends the conversation or leaves, messages are deleted 90 days later.
            </li>
            <li>You can withdraw this at any time in your privacy settings.</li>
          </ul>
          <Button className="mt-4" busy={busy === 'agree'} onClick={() => void agree()}>
            I agree — start messaging
          </Button>
        </Card>
      )}

      {view.canSend && (
        <form
          className="sticky bottom-24 z-20 flex flex-col gap-1.5 rounded-[26px] bg-white/90 p-2 shadow-float ring-1 ring-ink/[0.06] backdrop-blur-xl"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label htmlFor="message" className="sr-only">
            Message
          </label>
          <textarea
            id="message"
            rows={2}
            maxLength={MAX_MESSAGE_LENGTH}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              signalTyping(e.target.value);
            }}
            onBlur={stopTyping}
            placeholder="Write a message"
            className="resize-none rounded-[20px] bg-transparent px-3 py-2 text-body text-ink placeholder:text-ink-soft/60 focus:outline-none"
          />
          <div className="flex items-center justify-between gap-3 pl-3">
            <span className="text-caption text-ink-soft">
              {text.length}/{MAX_MESSAGE_LENGTH}
            </span>
            <Button
              type="submit"
              className="min-h-11 px-5"
              busy={busy === 'send'}
              disabled={!text.trim()}
            >
              <SendIcon size={18} /> Send
            </Button>
          </div>
        </form>
      )}

      {/* Friend chats (ADR 0036) are app-only: reporting them here isn't supported. */}
      {view.state !== 'UNAVAILABLE' && view.introductionId && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">Not comfortable?</h2>
          {panel === 'report' ? (
            <div className="mt-4">
              <ReportForm
                introductionId={view.introductionId!}
                hasConversation
                onCancel={() => setPanel('none')}
                onDone={() => {
                  setPanel('none');
                  void load();
                }}
              />
            </div>
          ) : panel === 'end' || panel === 'block' ? (
            <div className="mt-3">
              <p className="text-subheadline text-ink">
                {panel === 'end'
                  ? 'End this conversation? They will see that it has ended. You can still read past messages until they are deleted.'
                  : 'Block them? The conversation closes for both of you and you will never be suggested to each other again. They are not told that you blocked them.'}
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <Button
                  busy={busy === 'withdraw' || busy === 'block'}
                  onClick={() => void introAction(panel === 'end' ? 'withdraw' : 'block')}
                >
                  {panel === 'end' ? 'Yes, end it' : 'Yes, block'}
                </Button>
                <Button variant="secondary" onClick={() => setPanel('none')}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap gap-3">
              {isOpen && (
                <Button variant="secondary" onClick={() => setPanel('end')}>
                  End conversation
                </Button>
              )}
              <Button variant="secondary" onClick={() => setPanel('block')}>
                Block
              </Button>
              <Button variant="secondary" onClick={() => setPanel('report')}>
                Report
              </Button>
            </div>
          )}
        </Card>
      )}

      <UsageNote>
        Never send money or share financial details. Take your time, meet somewhere public, and tell
        someone you trust where you&apos;ll be.
      </UsageNote>
    </div>
  );
}
