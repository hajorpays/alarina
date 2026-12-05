'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  INTRODUCTION_STAGE_LABELS,
  type DisclosureItem,
  type IntroductionDetail,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card, Pill } from '@/components/ui';
import { AdireArt } from '@/components/art';
import { LockIcon, SparkIcon } from '@/components/icons';
import { FormError, UsageNote } from '@/components/form';
import { ReportForm } from '@/components/report-form';
import {
  MutualCelebration,
  celebrationSeen,
  markCelebrationSeen,
} from '@/components/mutual-celebration';
import { DetailSkeleton } from '@/components/skeleton';

/** One introduction, as only this participant sees it. */
export function IntroductionDetailView({ id }: { id: string }) {
  const router = useRouter();
  const [intro, setIntro] = useState<IntroductionDetail>();
  const [error, setError] = useState<string>();
  const [loadError, setLoadError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [celebrate, setCelebrate] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api<IntroductionDetail>(`/introductions/${encodeURIComponent(id)}`);
      setIntro(d);
      if (d.stage === 'INTRODUCED' && !celebrationSeen(d.id)) {
        markCelebrationSeen(d.id);
        setCelebrate(true);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401)
        router.replace(`/sign-in?next=/introductions/${encodeURIComponent(id)}`);
      else setLoadError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(action: 'approve' | 'decline' | 'withdraw' | 'block') {
    setBusy(action);
    setError(undefined);
    try {
      if (action === 'block') {
        await api(`/introductions/${id}/block`, { method: 'POST' });
        router.push('/introductions');
        return;
      }
      const d = await api<IntroductionDetail>(`/introductions/${id}/${action}`, { method: 'POST' });
      setIntro(d);
      if (action === 'approve' && d.stage === 'INTRODUCED') {
        markCelebrationSeen(d.id);
        setCelebrate(true);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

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
  if (!intro) return <DetailSkeleton />;

  const s = intro.stage;
  return (
    <div className="flex flex-col gap-6">
      <section className="relative animate-rise overflow-hidden rounded-[32px] shadow-float">
        <AdireArt
          seed={intro.id}
          rounded={false}
          className={`block aspect-[4/4.2] w-full sm:aspect-[16/11] ${s === 'CLOSED' ? 'grayscale-[60%]' : ''}`}
        />
        <div className="absolute left-4 right-4 top-4 flex flex-wrap items-center justify-between gap-2">
          <Pill tone="dark">{intro.source}</Pill>
          {s !== 'INTRODUCED' && s !== 'CLOSED' && (
            <Pill tone="dark">
              <LockIcon size={12} /> Name after two yeses
            </Pill>
          )}
        </div>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-midnight/90 via-midnight/55 to-transparent p-5 pt-20 text-snow sm:p-6">
          <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl">
            {s === 'INTRODUCED'
              ? 'You have both said yes'
              : s === 'CLOSED'
                ? 'This introduction has closed'
                : 'A possible introduction'}
          </h1>
          <p className="mt-1 text-subheadline text-snow/80">
            {INTRODUCTION_STAGE_LABELS[s]}
            {intro.respondBy ? ` · please answer by ${formatDate(intro.respondBy, false)}` : ''}
          </p>
          {s !== 'CLOSED' && intro.them.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-2">
              {intro.them.map((t, n) => (
                <li
                  key={`${t.label}-${n}`}
                  className="rounded-full bg-snow/15 px-3 py-1.5 text-footnote ring-1 ring-snow/20 backdrop-blur"
                >
                  <span className="text-snow/70">{t.label}: </span>
                  <span className="font-semibold">{t.value}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      <FormError message={error} />

      {s === 'CLOSED' ? (
        <Card>
          <p className="text-ink">{intro.closedMessage}</p>
          <p className="mt-2 text-subheadline text-ink-soft">
            That&apos;s completely normal. You won&apos;t be suggested to each other again.
          </p>
        </Card>
      ) : (
        <>
          <Card>
            <h2 className="text-lg font-semibold text-ink">
              {s === 'INTRODUCED' ? 'About them' : 'Their anonymous preview'}
            </h2>
            <p className="sr-only">The same details are shown on the card above.</p>
            <Items items={intro.them} empty="Nothing shared yet." />
            {s !== 'INTRODUCED' && (
              <p className="mt-3 text-subheadline text-ink-soft">
                Their name and other details are shared only if you both say yes.
              </p>
            )}
          </Card>

          {(intro.reasons.length > 0 || intro.friendNote) && (
            <Card>
              <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
                <span className="flex size-8 items-center justify-center rounded-xl bg-adire/10 text-adire">
                  <SparkIcon size={18} />
                </span>
                Why this was suggested
              </h2>
              {intro.reasons.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-ink">
                  {intro.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
              {intro.friendNote && (
                <p className="mt-4 rounded-[20px] bg-peach/70 p-4 font-display text-xl leading-snug text-ink">
                  &ldquo;{intro.friendNote}&rdquo;
                </p>
              )}
            </Card>
          )}

          {s === 'AWAITING_YOU' && (
            <Card>
              <h2 className="text-lg font-semibold text-ink">If you say yes, they will see</h2>
              <p className="mt-1 text-subheadline text-ink-soft">Before they decide:</p>
              <Items
                items={intro.youShare.anonymousPreview}
                empty="Nothing beyond your intention."
              />
              <p className="mt-3 text-subheadline text-ink-soft">
                Only once you have both said yes:
              </p>
              <Items items={intro.youShare.afterMutualApproval} empty="Nothing more." />
              <Link
                href="/matchmaking"
                className="mt-3 inline-block text-subheadline font-medium text-clay underline-offset-4 hover:underline"
              >
                Change what you share
              </Link>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <Button
                  variant="secondary"
                  className="min-h-14 sm:order-1"
                  busy={busy === 'decline'}
                  onClick={() => void act('decline')}
                >
                  No, thank you
                </Button>
                <Button
                  className="min-h-14 sm:order-2"
                  busy={busy === 'approve'}
                  onClick={() => void act('approve')}
                >
                  Yes, introduce us
                </Button>
              </div>
              <p className="mt-3 text-subheadline text-ink-soft">
                If you say no, they are only told that the introduction didn&apos;t move forward.
              </p>
            </Card>
          )}

          {s === 'AWAITING_THEM' && (
            <Card>
              <p className="text-ink">You said yes. If they do too, you&apos;ll see it here.</p>
              <Button
                variant="quiet"
                className="mt-2"
                busy={busy === 'decline'}
                onClick={() => void act('decline')}
              >
                Change my mind
              </Button>
            </Card>
          )}

          {s === 'INTRODUCED' && (
            <Card>
              <p className="text-ink">You can now message each other privately.</p>
              {intro.conversationId && (
                <Link
                  href={`/messages/${intro.conversationId}`}
                  className="mt-4 inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-6 text-subheadline font-semibold text-snow shadow-[0_6px_16px_-6px_rgb(20_33_61/0.6)] transition-transform hover:bg-indigo-soft active:scale-[0.97]"
                >
                  Open your conversation
                </Link>
              )}
              <Button
                variant="quiet"
                className="mt-2"
                busy={busy === 'withdraw'}
                onClick={() => void act('withdraw')}
              >
                Step back from this introduction
              </Button>
            </Card>
          )}

          <Card>
            <h2 className="text-lg font-semibold text-ink">Not comfortable?</h2>
            <p className="mt-1 text-subheadline text-ink-soft">
              Blocking ends this for good. They aren&apos;t told either way.
            </p>
            {reporting ? (
              <div className="mt-4">
                <ReportForm
                  introductionId={id}
                  hasConversation={Boolean(intro.conversationId)}
                  onCancel={() => setReporting(false)}
                  onDone={(blocked) => {
                    setReporting(false);
                    if (blocked) router.push('/introductions');
                  }}
                />
              </div>
            ) : confirmBlock ? (
              <div className="mt-4 flex flex-wrap gap-3">
                <Button busy={busy === 'block'} onClick={() => void act('block')}>
                  Yes, block
                </Button>
                <Button variant="secondary" onClick={() => setConfirmBlock(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap gap-3">
                <Button variant="secondary" onClick={() => setConfirmBlock(true)}>
                  Block
                </Button>
                <Button variant="secondary" onClick={() => setReporting(true)}>
                  Report
                </Button>
              </div>
            )}
          </Card>
        </>
      )}

      {celebrate && (
        <MutualCelebration
          introductionId={intro.id}
          conversationId={intro.conversationId}
          name={intro.them.find((t) => /name/i.test(t.label))?.value}
          selfSeed={`${intro.id}-you`}
          onClose={() => setCelebrate(false)}
        />
      )}

      <UsageNote>
        Verification confirms identity, not character. Meet somewhere public and tell someone you
        trust.
      </UsageNote>
    </div>
  );
}

function Items({ items, empty }: { items: DisclosureItem[]; empty: string }) {
  if (items.length === 0) return <p className="mt-2 text-subheadline text-ink-soft">{empty}</p>;
  return (
    <dl className="mt-3 grid gap-2 text-subheadline sm:grid-cols-[9rem_1fr]">
      {items.map((i, n) => (
        <div key={`${i.label}-${n}`} className="contents">
          <dt className="text-ink-soft">{i.label}</dt>
          <dd className="font-medium text-ink">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
