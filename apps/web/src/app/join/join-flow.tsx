'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import type { ParticipantView } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui';
import { Checkbox, FormError } from '@/components/form';
import { FormSkeleton } from '@/components/skeleton';

/** Two separate, unbundled consents (CLAUDE.md §6.3). Marketing is never asked here. */
export function JoinFlow() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [participation, setParticipation] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [single, setSingle] = useState(false);
  const [recommender, setRecommender] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<ParticipantView>('/participants/me')
      .then((v) => {
        if (v.status === 'ONBOARDING') router.replace('/onboarding');
        else if (v.status === 'ACTIVE') router.replace('/matchmaking');
        else {
          setRecommender(v.recommenderOnly);
          setReady(true);
        }
      })
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/join');
        else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
      });
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api('/participants/me/start', {
        method: 'POST',
        // Only singles take part (ADR 0048).
        body: { consentParticipation: participation, consentPreferenceProcessing: processing, relationshipStatus: 'SINGLE' },
      });
      router.push('/onboarding');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (!ready) {
    return error ? <FormError message={error} /> : <FormSkeleton fields={3} />;
  }

  if (recommender) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-title text-4xl text-ink">You’re here for your friends</h1>
        <p className="leading-relaxed text-ink-soft">
          Matchmaking on Alárinà is for singles. You said you’re not single, so you help friends as a
          recommender. If that changes, update it in the app under You.
        </p>
        <Link href="/home" className="text-clay underline underline-offset-4">
          Back to home
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-6">
      <div>
        <p className="text-footnote font-semibold uppercase tracking-[0.14em] text-adire">
          Private matchmaking
        </p>
        <h1 className="mt-3 font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Let love find you through your people
        </h1>
      </div>
      <div className="space-y-3 leading-relaxed text-ink-soft">
        <p>Before you start, here is exactly how this works:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Your answers stay private. There is no public profile and nobody can browse you.</li>
          <li>
            We use your answers only to suggest introductions, and you choose what anyone sees.
          </li>
          <li>Every introduction needs both of you to say yes.</li>
          <li>Your friends never see your answers, your introductions or your conversations.</li>
          <li>You can pause, change your answers or leave at any time.</li>
        </ul>
      </div>

      <fieldset className="flex flex-col gap-4 rounded-[24px] glass p-5">
        <legend className="sr-only">Your consent</legend>
        <Checkbox id="single" checked={single} onChange={setSingle}>
          I’m single: not married, engaged or in a relationship.
        </Checkbox>
        <Checkbox id="participation" checked={participation} onChange={setParticipation}>
          I want to take part in private matchmaking on Alárinà.
        </Checkbox>
        <Checkbox id="processing" checked={processing} onChange={setProcessing}>
          I agree to Alárinà using the answers I give to suggest introductions, as described in the{' '}
          <Link href="/legal" target="_blank" className="text-clay underline underline-offset-4">
            Privacy Notice
          </Link>
          .
        </Checkbox>
      </fieldset>

      <FormError message={error} />
      <Button type="submit" busy={busy} disabled={!single || !participation || !processing}>
        Start setting up
      </Button>
      <p className="text-subheadline text-ink-soft">
        This doesn&apos;t put you forward for anyone yet.
      </p>
    </form>
  );
}
