'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  CREDIBILITY_INDICATORS,
  INTENTION_LABELS,
  locationLabel,
  VERIFICATION_STATUS_TEXT,
  type DisclosurePreview,
  type ParticipantView,
  type PoolView,
  type ReceivedRecommendation,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { FormError, UsageNote } from '@/components/form';
import { PreviewPanel, SECTION_LABELS } from '../onboarding/steps';
import { FormSkeleton } from '@/components/skeleton';

const POOL_LABELS: Record<PoolView['status'], string> = {
  OPTED_IN: 'On',
  PAUSED: 'Paused',
  OPTED_OUT: 'Off',
};

export function MatchmakingView() {
  const router = useRouter();
  const params = useSearchParams();
  const [view, setView] = useState<ParticipantView>();
  const [preview, setPreview] = useState<DisclosurePreview>();
  const [pendingRecs, setPendingRecs] = useState(0);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [confirmLeave, setConfirmLeave] = useState(false);

  const load = useCallback(async () => {
    try {
      const v = await api<ParticipantView>('/participants/me');
      if (v.status === 'NOT_STARTED' || v.status === 'WITHDRAWN') return router.replace('/join');
      if (v.status === 'ONBOARDING') return router.replace('/onboarding?step=review');
      setView(v);
      const [pv, recs] = await Promise.all([
        api<DisclosurePreview>('/privacy/disclosure-preview'),
        api<ReceivedRecommendation[]>('/recommendations/me'),
      ]);
      setPreview(pv);
      setPendingRecs(recs.filter((r) => r.status === 'PENDING').length);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/matchmaking');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, fn: () => Promise<unknown>, reload = true) {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
      if (reload) await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }
  const pool = (action: string, extra: object = {}) =>
    run(action, () => api('/matching/preferences', { method: 'POST', body: { action, ...extra } }));

  if (!view) {
    return error ? <FormError message={error} /> : <FormSkeleton fields={3} />;
  }

  const p = view.pool;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Your matchmaking
        </h1>
        <p className="mt-2 text-ink-soft">
          {params.get('activated')
            ? 'You are set up. One more choice below decides whether we may suggest you to others.'
            : `Active since ${view.activatedAt ? formatDate(view.activatedAt) : 'recently'}. Only you can see this page.`}
        </p>
      </div>
      <FormError message={error} />

      <Card>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">Introductions from Alárinà</h2>
            <p className="mt-1 text-subheadline text-ink-soft">
              {POOL_LABELS[p.status]}
              {p.status === 'PAUSED' && p.pausedUntil ? ` until ${formatDate(p.pausedUntil)}` : ''}
            </p>
          </div>
        </div>
        <p className="mt-3 text-subheadline leading-relaxed text-ink-soft">
          When on, Alárinà may suggest you to other members who have it on too, including people
          outside your friends&apos; networks. Nobody learns who you are unless you both say yes.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          {p.status === 'OPTED_OUT' && (
            <Button busy={busy === 'OPT_IN'} onClick={() => void pool('OPT_IN')}>
              Turn on introductions
            </Button>
          )}
          {p.status === 'OPTED_IN' && (
            <>
              <Button
                variant="secondary"
                busy={busy === 'PAUSE'}
                onClick={() => void pool('PAUSE', { pauseDays: 30 })}
              >
                Pause for 30 days
              </Button>
              <Button
                variant="quiet"
                busy={busy === 'OPT_OUT'}
                onClick={() => void pool('OPT_OUT')}
              >
                Turn off
              </Button>
            </>
          )}
          {p.status === 'PAUSED' && (
            <>
              <Button busy={busy === 'RESUME'} onClick={() => void pool('RESUME')}>
                Resume now
              </Button>
              <Button
                variant="quiet"
                busy={busy === 'OPT_OUT'}
                onClick={() => void pool('OPT_OUT')}
              >
                Turn off
              </Button>
            </>
          )}
        </div>
        {p.status !== 'OPTED_OUT' && p.blockers.length > 0 && (
          <div className="mt-4 rounded-xl bg-sand p-4 text-subheadline text-ink-soft">
            <p className="font-medium text-ink">You won&apos;t be considered yet because:</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {p.blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {view.missing.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">A few answers are needed</h2>
          <ul className="mt-2 space-y-1">
            {view.missing.map((m) => (
              <li key={m} className="text-subheadline text-ink">
                {SECTION_LABELS[m]}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="text-lg font-semibold text-ink">Your answers</h2>
        <ul className="mt-3 divide-y divide-line text-subheadline">
          <Row
            label="About you"
            value={view.state ? locationLabel(view.state, view.area) : '—'}
            step="about"
          />
          <Row
            label="Looking for"
            value={view.intention ? INTENTION_LABELS[view.intention.intention] : '—'}
            step="intention"
          />
          <Row
            label="Age range"
            value={
              view.preferences.ageMin
                ? `${view.preferences.ageMin}–${view.preferences.ageMax}`
                : '—'
            }
            step="partner"
          />
          <Row
            label="Values and lifestyle"
            value="Children, smoking, drinking, deal-breakers"
            step="values"
          />
          <Row
            label="Interests"
            value={
              view.preferences.interests.length
                ? `${view.preferences.interests.length} chosen`
                : 'None'
            }
            step="interests"
          />
          <Row label="What others may see" value="Disclosure settings" step="privacy" />
        </ul>
      </Card>

      {preview && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">
            Preview: what a suggested match would see
          </h2>
          <div className="mt-4">
            <PreviewPanel preview={preview} />
          </div>
        </Card>
      )}

      <Card>
        <h2 className="text-lg font-semibold text-ink">Trust</h2>
        {view.indicators.length > 0 && (
          <ul className="mt-4 flex flex-col gap-2">
            {view.indicators.map((k) => (
              <li key={k} className="rounded-xl bg-sand px-4 py-3">
                <p className="text-subheadline font-medium text-ink">
                  {CREDIBILITY_INDICATORS[k].label}
                </p>
                <p className="text-subheadline text-ink-soft">
                  {CREDIBILITY_INDICATORS[k].description}
                </p>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex flex-col gap-2 text-subheadline">
          <p className="text-ink-soft">{VERIFICATION_STATUS_TEXT[view.verificationStatus]}</p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/verification"
              className="inline-flex min-h-12 items-center justify-center rounded-full glass px-6 text-subheadline font-semibold text-ink transition-transform hover:bg-white/80 active:scale-[0.97]"
            >
              {view.verificationStatus === 'VERIFIED' ? 'Verification details' : 'Verify identity'}
            </Link>
            <Link
              href="/recommendations"
              className="inline-flex min-h-12 items-center justify-center rounded-full glass px-6 text-subheadline font-semibold text-ink transition-transform hover:bg-white/80 active:scale-[0.97]"
            >
              Recommendations{pendingRecs > 0 ? ` (${pendingRecs} new)` : ''}
            </Link>
          </div>
        </div>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold text-ink">Trusted circle</h2>
        <p className="mt-1 text-subheadline text-ink-soft">
          Friends who may recommend you or suggest people for you.
        </p>
        <Link
          href="/trusted-circle"
          className="mt-4 inline-flex min-h-12 items-center justify-center rounded-full glass px-6 text-subheadline font-semibold text-ink transition-transform hover:bg-white/80 active:scale-[0.97]"
        >
          Manage trusted circle
        </Link>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold text-ink">Leave matchmaking</h2>
        {!confirmLeave ? (
          <>
            <p className="mt-1 text-subheadline text-ink-soft">
              Your matchmaking answers are deleted and your trusted circle is removed. Your account
              stays, so you can still nominate friends — and rejoin later if you want.
            </p>
            <Button variant="secondary" className="mt-4" onClick={() => setConfirmLeave(true)}>
              Leave matchmaking
            </Button>
          </>
        ) : (
          <>
            <UsageNote>
              This permanently deletes your matchmaking answers. It can&apos;t be undone, but you
              can set up again from scratch at any time.
            </UsageNote>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button
                busy={busy === 'withdraw'}
                onClick={() =>
                  void run(
                    'withdraw',
                    async () => {
                      await api('/participants/me/withdraw', { method: 'POST' });
                      router.replace('/home');
                    },
                    false,
                  )
                }
              >
                Yes, delete my answers and leave
              </Button>
              <Button variant="quiet" onClick={() => setConfirmLeave(false)}>
                Keep my matchmaking
              </Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

function Row({ label, value, step }: { label: string; value: string; step: string }) {
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="font-medium text-ink">{label}</p>
        <p className="text-ink-soft">{value}</p>
      </div>
      <Link
        href={`/onboarding?step=${step}`}
        className="text-clay underline-offset-4 hover:underline"
      >
        Edit
      </Link>
    </li>
  );
}
