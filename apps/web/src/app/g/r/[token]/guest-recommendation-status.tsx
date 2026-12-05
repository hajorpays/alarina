'use client';

import { useEffect, useState } from 'react';
import type { GuestRecommendationView, RecommenderVisibleStatus } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui';
import { FormError } from '@/components/form';
import { formatDate } from '@/lib/format';
import { FormSkeleton } from '@/components/skeleton';

const STATUS: Record<RecommenderVisibleStatus, string> = {
  SENT: 'Waiting for them to look at it',
  RESPONDED: 'They have looked at it',
  WITHDRAWN: 'You withdrew it',
};

/** A guest recommender's private view (ADR 0030): status only, never whether it was used. */
export function GuestRecommendationStatus({ token }: { token: string }) {
  const [r, setR] = useState<GuestRecommendationView | 'gone'>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<GuestRecommendationView>('/guest/recommendations/status', {
      method: 'POST',
      body: { token },
    })
      .then(setR)
      .catch(() => setR('gone'));
  }, [token]);

  async function withdraw() {
    setError(undefined);
    setBusy(true);
    try {
      setR(
        await api<GuestRecommendationView>('/guest/recommendations/withdraw', {
          method: 'POST',
          body: { token },
        }),
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (r === undefined) return <FormSkeleton fields={1} />;
  if (r === 'gone') {
    return (
      <div className="flex flex-col gap-3 py-8">
        <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
          Link not found
        </h1>
        <p className="text-ink-soft">This link isn&apos;t valid any more.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-footnote font-semibold uppercase tracking-wide text-ink-soft">
          Your recommendation
        </p>
        <h1 className="mt-1 font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
          {r.participantName}
        </h1>
        <p className="mt-2 text-ink-soft">Written {formatDate(r.createdAt, false)}</p>
      </div>
      <p role="status" className="rounded-2xl bg-sand p-4 text-body font-medium text-ink">
        {STATUS[r.status]}
      </p>
      <FormError message={error} />
      {r.status !== 'WITHDRAWN' && (
        <Button variant="secondary" busy={busy} onClick={() => void withdraw()}>
          Withdraw recommendation
        </Button>
      )}
    </div>
  );
}
