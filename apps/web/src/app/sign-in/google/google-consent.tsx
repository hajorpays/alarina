'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import type { PendingGoogleSignInView } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui';
import { describeDevice } from '@/lib/format';
import { ConsentBoxes } from '../sign-in-flow';

/**
 * The last step of a first "Continue with Google" (ADR 0029): the person confirms 18+ and the
 * Terms themselves before any account exists. Name and other details come later, in the app.
 */
export function GoogleConsent({ next }: { next: string }) {
  const router = useRouter();
  const [view, setView] = useState<PendingGoogleSignInView | 'expired'>();
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<PendingGoogleSignInView>('/auth/google/pending')
      .then(setView)
      .catch(() => setView('expired'));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      await api('/auth/google/complete', {
        method: 'POST',
        body: { acceptTerms: terms, confirmAdult: adult, deviceLabel: describeDevice() },
      });
      router.replace(next);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'GOOGLE_SIGN_IN_EXPIRED') setView('expired');
      else setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (view === 'expired') {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
          This sign-in expired
        </h1>
        <Link
          href="/sign-in"
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-6 font-semibold text-white"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-5">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
          One last step
        </h1>
        <p className="mt-2 text-ink-soft">
          {view ? (
            <>
              Creating your account for{' '}
              <span className="font-medium text-ink">{view.emailMasked}</span>.
            </>
          ) : (
            ' '
          )}
        </p>
      </div>
      <ConsentBoxes adult={adult} onAdult={setAdult} terms={terms} onTerms={setTerms} />
      {error && (
        <p role="alert" className="text-subheadline text-danger">
          {error}
        </p>
      )}
      <Button type="submit" busy={busy} disabled={!view || !adult || !terms}>
        Create account
      </Button>
    </form>
  );
}
