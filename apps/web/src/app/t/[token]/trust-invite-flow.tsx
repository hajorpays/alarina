'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { TRUST_PERMISSIONS, type TrustInviteView } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui';
import { FormError } from '@/components/form';
import { GuestRecommendForm } from './guest-recommend-form';
import { FormSkeleton } from '@/components/skeleton';

/**
 * A matchmaker accepting a participant's trusted-circle link. Signed-in people accept it here.
 * Someone not signed in can write a recommendation without an account when it is a recommender
 * link (ADR 0030); other links need an account.
 */
export function TrustInviteFlow({ token, showDevHint }: { token: string; showDevHint: boolean }) {
  const router = useRouter();
  const [invite, setInvite] = useState<TrustInviteView>();
  const [loadError, setLoadError] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [guest, setGuest] = useState(false);

  useEffect(() => {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      setLoadError("This link isn't valid. Ask your friend to send a new one.");
      return;
    }
    api<TrustInviteView>('/trusted-by/invites/view', { method: 'POST', body: { token } })
      .then(setInvite)
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401) {
          // Not signed in: a recommender link can be used without an account.
          api<TrustInviteView>('/guest/recommendations/invite', { method: 'POST', body: { token } })
            .then((v) => {
              if (v.permission !== 'RECOMMENDER') {
                router.replace(`/sign-in?next=${encodeURIComponent(`/t/${token}`)}`);
                return;
              }
              setGuest(true);
              setInvite(v);
            })
            .catch((err: unknown) =>
              setLoadError(err instanceof ApiError ? err.message : 'Something went wrong.'),
            );
        } else setLoadError(e instanceof ApiError ? e.message : 'Something went wrong.');
      });
  }, [token, router]);

  async function accept() {
    setBusy(true);
    setError(undefined);
    try {
      await api('/trusted-by/invites/accept', { method: 'POST', body: { token } });
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <div className="py-8">
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          This link isn&apos;t working
        </h1>
        <p className="mt-3 text-ink-soft">{loadError}</p>
      </div>
    );
  }
  if (!invite) return <FormSkeleton fields={2} label="Opening…" />;

  if (guest) {
    return (
      <div className="flex flex-col gap-5">
        <GuestRecommendForm
          token={token}
          participantName={invite.participantName}
          showDevHint={showDevHint}
        />
        <p className="text-center text-subheadline text-ink-soft">
          Have an account?{' '}
          <Link
            href={`/sign-in?next=${encodeURIComponent(`/t/${token}`)}`}
            className="font-semibold text-clay"
          >
            Sign in
          </Link>
        </p>
      </div>
    );
  }

  const perm = TRUST_PERMISSIONS[invite.permission];
  if (done) {
    return (
      <div className="flex flex-col gap-4 py-8">
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          You&apos;re in {invite.participantName}&apos;s circle
        </h1>
        <p className="text-ink-soft">
          Thank you. {invite.participantName} can change or remove this at any time.
        </p>
        <Link
          href="/home"
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-6 text-subheadline font-semibold text-snow shadow-[0_6px_16px_-6px_rgb(20_33_61/0.6)] transition-transform hover:bg-indigo-soft active:scale-[0.97]"
        >
          Go to home
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-footnote font-semibold uppercase tracking-[0.14em] text-adire">
          Trusted circle
        </p>
        <h1 className="mt-3 font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          {invite.participantName} trusts you
        </h1>
      </div>
      <div className="space-y-3 leading-relaxed text-ink-soft">
        <p>
          They&apos;d like to add you as their{' '}
          <span className="font-medium text-ink">{perm.label.toLowerCase()}</span>.{' '}
          {perm.description}
        </p>
        <p>
          You won&apos;t see their answers, introductions or conversations, and you can&apos;t
          accept or decline anything on their behalf. Please keep their participation private.
        </p>
      </div>
      <FormError message={error} />
      <Button busy={busy} onClick={() => void accept()}>
        Accept
      </Button>
      <Link
        href="/home"
        className="text-center text-subheadline text-clay underline-offset-4 hover:underline"
      >
        Not now
      </Link>
    </div>
  );
}
