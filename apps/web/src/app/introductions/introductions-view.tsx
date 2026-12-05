'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  INTRODUCTION_STAGE_LABELS,
  type BlockView,
  type IntroductionSummary,
  type ReferralSent,
  type TrustedCircleView,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card, PageTitle, Pill } from '@/components/ui';
import { AdireArt, AdireTexture, EmptyCups } from '@/components/art';
import { ChevronRight, LockIcon, SparkIcon } from '@/components/icons';
import { MatchStories } from './match-stories';
import { FormError, NoteField, SelectField, UsageNote } from '@/components/form';
import { CardsSkeleton } from '@/components/skeleton';

/** The participant's own introductions. Nobody else — friends included — can see this page. */
export function IntroductionsView() {
  const router = useRouter();
  const [items, setItems] = useState<IntroductionSummary[]>();
  const [blocks, setBlocks] = useState<BlockView[]>([]);
  const [circle, setCircle] = useState<TrustedCircleView>();
  const [requests, setRequests] = useState<ReferralSent[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [helper, setHelper] = useState('');
  const [note, setNote] = useState('');
  const [asked, setAsked] = useState(false);
  const [stories, setStories] = useState(false);

  const load = useCallback(async () => {
    try {
      const [i, b, c, r] = await Promise.all([
        api<IntroductionSummary[]>('/introductions'),
        api<BlockView[]>('/blocks'),
        api<TrustedCircleView>('/trusted-circle').catch(() => undefined),
        api<{ sent: ReferralSent[] }>('/network-referrals'),
      ]);
      setItems(i);
      setBlocks(b);
      setCircle(c);
      setRequests(r.sent.filter((s) => s.kind === 'PARTICIPANT_REQUEST'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/introductions');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function unblock(id: string) {
    setBusy(id);
    setError(undefined);
    try {
      await api(`/blocks/${id}`, { method: 'DELETE' });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  async function askForHelp() {
    setBusy('ask');
    setError(undefined);
    try {
      await api('/network-referrals/requests', {
        method: 'POST',
        body: { memberId: helper, note: note.trim() || undefined },
      });
      setAsked(true);
      setNote('');
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  if (!items) {
    return error ? <FormError message={error} /> : <CardsSkeleton />;
  }

  const open = items.filter((i) => i.stage !== 'CLOSED');
  const closed = items.filter((i) => i.stage === 'CLOSED');
  const waiting = open.filter((i) => i.stage === 'AWAITING_YOU');
  const helpers = circle?.members.filter((m) => m.permission === 'TRUSTED_MATCHMAKER') ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageTitle eyebrow="Matches" title="Your introductions">
        Names are shared only if you both say yes.
      </PageTitle>
      <FormError message={error} />

      {waiting.length > 0 && (
        <button
          type="button"
          onClick={() => setStories(true)}
          className="group relative flex items-center gap-4 overflow-hidden rounded-[28px] bg-indigo p-4 text-left text-snow shadow-float transition-transform duration-300 ease-[var(--ease-spring)] active:scale-[0.98]"
        >
          <AdireTexture className="absolute inset-0 opacity-[0.08]" variant="oniko" />
          <span className="relative flex -space-x-5" aria-hidden="true">
            {waiting.slice(0, 3).map((w, n) => (
              <span
                key={w.id}
                className="block h-16 w-12 overflow-hidden rounded-2xl ring-2 ring-indigo transition-transform duration-500 ease-[var(--ease-spring)] group-hover:-translate-y-1"
                style={{ rotate: `${(n - 1) * 6}deg`, transitionDelay: `${n * 40}ms` }}
              >
                <AdireArt seed={w.id} rounded={false} className="size-full" />
              </span>
            ))}
          </span>
          <span className="relative min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-caption font-semibold uppercase tracking-wider text-blush/80">
              <SparkIcon size={14} /> {waiting.length} waiting for you
            </span>
            <span className="mt-0.5 block font-display text-2xl leading-tight">
              Review your introductions
            </span>
          </span>
          <ChevronRight
            size={22}
            className="text-snow/70 transition-transform group-hover:translate-x-1"
          />
        </button>
      )}

      {open.length === 0 ? (
        <Card className="flex flex-col items-center py-10 text-center">
          <EmptyCups className="w-40" />
          <h2 className="mt-5 font-display text-2xl text-ink">No wahala — nothing yet</h2>
          <p className="mt-2 max-w-sm text-subheadline text-ink-soft">
            Good introductions take a little time.
          </p>
          <Link href="/matchmaking" className="mt-5 text-subheadline font-semibold text-clay">
            Check your matchmaking settings
          </Link>
        </Card>
      ) : (
        <IntroGrid items={open} />
      )}

      {closed.length > 0 && (
        <section>
          <h2 className="mb-3 px-1 text-footnote font-semibold uppercase tracking-[0.12em] text-ink-soft">
            Recently closed
          </h2>
          <IntroRows items={closed} />
        </section>
      )}

      {helpers.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">Ask a trusted matchmaker for help</h2>
          <p className="mt-1 text-subheadline leading-relaxed text-ink-soft">
            They see your anonymous preview, never your answers. You still decide.
          </p>
          <div className="mt-4 flex flex-col gap-4">
            <SelectField id="helper" label="Who to ask" value={helper} onChange={setHelper}>
              <option value="">Choose…</option>
              {helpers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </SelectField>
            <NoteField id="help-note" value={note} onChange={setNote} label="A note for them" />
            <Button
              className="self-start"
              disabled={!helper}
              busy={busy === 'ask'}
              onClick={() => void askForHelp()}
            >
              Ask for help
            </Button>
            {asked && (
              <p className="text-subheadline text-sage" role="status">
                Sent. They&apos;ll see it next time they open Alárinà.
              </p>
            )}
          </div>
          {requests.length > 0 && (
            <ul className="mt-4 divide-y divide-line text-subheadline">
              {requests.map((r) => (
                <li key={r.id} className="flex justify-between gap-4 py-2">
                  <span className="text-ink">{r.recipientName ?? 'A trusted matchmaker'}</span>
                  <span className="text-ink-soft">
                    {r.status === 'SUGGESTED'
                      ? 'Suggested someone'
                      : r.status === 'CLOSED'
                        ? 'Closed'
                        : 'Asked'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {blocks.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">People you blocked</h2>
          <ul className="mt-3 divide-y divide-line">
            {blocks.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="font-medium text-ink">{b.label}</p>
                  <p className="text-subheadline text-ink-soft">
                    Blocked {formatDate(b.createdAt, false)}
                  </p>
                </div>
                <Button variant="quiet" busy={busy === b.id} onClick={() => void unblock(b.id)}>
                  Unblock
                </Button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-subheadline text-ink-soft">
            Unblocking doesn&apos;t bring back the introduction; you won&apos;t be suggested to each
            other again.
          </p>
        </Card>
      )}

      {stories && (
        <MatchStories
          items={waiting}
          onClose={(changed) => {
            setStories(false);
            if (changed) void load();
          }}
        />
      )}

      <UsageNote>
        Suggestions come from Alárinà&apos;s matching (only if you have introductions switched on in{' '}
        <Link
          href="/matchmaking"
          className="font-medium text-clay underline-offset-4 hover:underline"
        >
          matchmaking settings
        </Link>
        ) or from friends who trust you to suggest people. Identity verification and recommendations
        help, but they are not a guarantee about anyone — meet somewhere public and tell a friend.
      </UsageNote>
    </div>
  );
}

const stagePill: Record<IntroductionSummary['stage'], 'accent' | 'neutral' | 'good'> = {
  AWAITING_YOU: 'accent',
  AWAITING_THEM: 'neutral',
  INTRODUCED: 'good',
  CLOSED: 'neutral',
};

/** Open introductions as tall cover cards — art is abstract, never a picture of the person. */
function IntroGrid({ items }: { items: IntroductionSummary[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {items.map((i, n) => (
        <li key={i.id} className="animate-rise" style={{ animationDelay: `${n * 60}ms` }}>
          <Link
            href={`/introductions/${i.id}`}
            className="group relative block overflow-hidden rounded-[28px] shadow-float transition-transform active:scale-[0.98]"
          >
            <AdireArt
              seed={i.id}
              rounded={false}
              className="block aspect-[4/4.6] w-full transition-transform duration-500 group-hover:scale-[1.03]"
            />
            <span className="absolute left-4 top-4">
              <Pill
                tone={i.stage === 'AWAITING_YOU' ? 'accent' : 'dark'}
                className={i.stage === 'AWAITING_YOU' ? 'bg-white text-clay-deep' : ''}
              >
                {INTRODUCTION_STAGE_LABELS[i.stage]}
              </Pill>
            </span>
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-midnight/90 via-midnight/50 to-transparent p-5 pt-16 text-snow">
              <p className="text-caption font-semibold uppercase tracking-wider text-snow/70">
                {i.source}
              </p>
              <p className="mt-1 font-display text-title1 leading-tight">
                {i.stage === 'INTRODUCED' ? 'You both said yes' : 'A possible introduction'}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-subheadline text-snow/80">
                {i.stage !== 'INTRODUCED' && <LockIcon size={14} />}
                {i.respondBy
                  ? `Answer by ${formatDate(i.respondBy, false)}`
                  : formatDate(i.createdAt, false)}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function IntroRows({ items }: { items: IntroductionSummary[] }) {
  return (
    <ul className="divide-y divide-ink/[0.06] overflow-hidden rounded-[24px] glass">
      {items.map((i) => (
        <li key={i.id}>
          <Link
            href={`/introductions/${i.id}`}
            className="flex items-center gap-4 px-4 py-3 hover:bg-sand/50"
          >
            <AdireArt seed={i.id} className="h-14 w-12 shrink-0 opacity-60 grayscale-[40%]" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">{i.source}</p>
              <p className="text-subheadline text-ink-soft">{formatDate(i.createdAt, false)}</p>
            </div>
            <Pill tone={stagePill[i.stage]}>{INTRODUCTION_STAGE_LABELS[i.stage]}</Pill>
            <ChevronRight size={18} className="text-ink-soft/60" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
