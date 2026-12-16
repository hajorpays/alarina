'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReferralReceived } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button, buttonStyles } from '@/components/ui';
import { FormError } from '@/components/form';
import { FormSkeleton } from '@/components/skeleton';
import { memberAppUrl } from '@/lib/member-app';

/** A matchmaker opening a referral link. Shows who sent it — nothing about the person yet. */
export function ReferralLinkFlow({ token }: { token: string }) {
  const router = useRouter();
  const [ref, setRef] = useState<ReferralReceived>();
  const [loadError, setLoadError] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const appLink = `alarina://r/${token}`;

  useEffect(() => {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      setLoadError("This link isn't valid. Ask your friend to send a new one.");
      return;
    }
    api<ReferralReceived>('/network-referrals/view', { method: 'POST', body: { token } })
      .then(setRef)
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401) {
          setSignedOut(true);
        } else setLoadError(e instanceof ApiError ? e.message : 'Something went wrong.');
      });
  }, [token, router]);

  async function accept() {
    setBusy(true);
    setError(undefined);
    try {
      await api('/network-referrals/accept', { method: 'POST', body: { token } });
      window.location.assign(memberAppUrl('/refer'));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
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
  if (signedOut) {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <p className="text-footnote font-semibold uppercase tracking-[0.14em] text-adire">
            Private referral
          </p>
          <h1 className="mt-1 font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
            Someone would like your help
          </h1>
          <p className="mt-3 leading-relaxed text-ink-soft">
            Open it in the MyAlárinà app, or sign in here to see who it&apos;s from.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <a href={appLink} className={`${buttonStyles.base} ${buttonStyles.primary}`}>
            Open in the MyAlárinà app
          </a>
          <Button
            variant="secondary"
            onClick={() => router.replace(`/sign-in?next=${encodeURIComponent(`/r/${token}`)}`)}
          >
            Sign in on the web
          </Button>
        </div>
      </div>
    );
  }
  if (!ref) return <FormSkeleton fields={2} label="Opening…" />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-footnote font-semibold uppercase tracking-[0.14em] text-adire">
          Private referral
        </p>
        <h1 className="mt-1 font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          {ref.fromName} would like your help
        </h1>
        <p className="mt-3 leading-relaxed text-ink-soft">
          {ref.fromName} has a friend looking for a meaningful relationship and wonders whether you
          know someone suitable. If you take a look, you&apos;ll see an anonymous preview — not
          their name or contact details.
        </p>
      </div>
      {ref.note && (
        <p className="rounded-xl bg-sand p-4 leading-relaxed text-ink">&ldquo;{ref.note}&rdquo;</p>
      )}
      <FormError message={error} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button busy={busy} onClick={() => void accept()}>
          Take a look
        </Button>
        <Button variant="secondary" onClick={() => router.push('/home')}>
          Not now
        </Button>
      </div>
      <p className="text-subheadline text-ink-soft">
        Taking a look is not a commitment. Anyone you suggest decides for themselves.
      </p>
    </div>
  );
}
