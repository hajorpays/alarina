'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  ACQUAINTANCE_DURATIONS,
  ANONYMOUS_SENDER,
  NOMINEE_RELATIONSHIPS,
  type ReceivedRecommendation,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { Checkbox, FormError, UsageNote } from '@/components/form';
import { ListSkeleton } from '@/components/skeleton';

/** Recommendations about the signed-in participant. Only they ever see this list. */
export function RecommendationsManager() {
  const router = useRouter();
  const [items, setItems] = useState<ReceivedRecommendation[]>();
  const [share, setShare] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();

  const load = useCallback(async () => {
    try {
      setItems(await api<ReceivedRecommendation[]>('/recommendations/me'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401)
        router.replace('/sign-in?next=/recommendations');
      else if (e instanceof ApiError && e.code === 'PARTICIPATION_NOT_STARTED')
        router.replace('/join');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(key: string, path: string, method: 'POST' | 'PATCH', body?: object) {
    setBusy(key);
    setError(undefined);
    try {
      setItems(await api<ReceivedRecommendation[]>(path, { method, body }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  if (!items) {
    return error ? <FormError message={error} /> : <ListSkeleton rows={2} />;
  }

  const pending = items.filter((i) => i.status === 'PENDING');
  const accepted = items.filter((i) => i.status === 'ACCEPTED');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Recommendations
        </h1>
        <p className="mt-2 leading-relaxed text-ink-soft">Nothing is used until you accept it.</p>
      </div>
      <FormError message={error} />

      <Card>
        <h2 className="text-lg font-semibold text-ink">Waiting for you</h2>
        {pending.length === 0 ? (
          <p className="mt-2 text-subheadline text-ink-soft">Nothing new.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-col gap-3 py-4">
                <Summary r={r} />
                <Checkbox
                  id={`share-${r.id}`}
                  checked={share[r.id] ?? false}
                  onChange={(v) => setShare((s) => ({ ...s, [r.id]: v }))}
                >
                  Also show the note to someone after you both say yes (their name is never shown)
                </Checkbox>
                <div className="flex flex-wrap gap-3">
                  <Button
                    busy={busy === `a-${r.id}`}
                    onClick={() =>
                      void act(`a-${r.id}`, `/recommendations/${r.id}/accept`, 'POST', {
                        shareNote: share[r.id] ?? false,
                      })
                    }
                  >
                    Accept
                  </Button>
                  <Button
                    variant="secondary"
                    busy={busy === `d-${r.id}`}
                    onClick={() =>
                      void act(`d-${r.id}`, `/recommendations/${r.id}/decline`, 'POST')
                    }
                  >
                    Decline
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="text-lg font-semibold text-ink">Accepted</h2>
        {accepted.length === 0 ? (
          <p className="mt-2 text-subheadline text-ink-soft">None yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {accepted.map((r) => (
              <li key={r.id} className="flex flex-col gap-3 py-4">
                <Summary r={r} />
                {r.note && (
                  <Checkbox
                    id={`shared-${r.id}`}
                    checked={r.shareNote}
                    onChange={(v) =>
                      void act(`s-${r.id}`, `/recommendations/${r.id}`, 'PATCH', { shareNote: v })
                    }
                  >
                    Show the note after you both say yes
                  </Checkbox>
                )}
                <Button
                  variant="quiet"
                  className="self-start"
                  busy={busy === `d-${r.id}`}
                  onClick={() => void act(`d-${r.id}`, `/recommendations/${r.id}/decline`, 'POST')}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <UsageNote>
        Accepted ones show as &ldquo;Friend recommended&rdquo;. A friend&apos;s view, not a
        guarantee.
      </UsageNote>
    </div>
  );
}

function Summary({ r }: { r: ReceivedRecommendation }) {
  return (
    <div>
      <p className="font-medium text-ink">
        {r.recommenderName ?? `${ANONYMOUS_SENDER[r.relationship]} in your trusted circle`}
      </p>
      <p className="text-subheadline text-ink-soft">
        {NOMINEE_RELATIONSHIPS[r.relationship]}
        {r.acquaintance ? ` · ${ACQUAINTANCE_DURATIONS[r.acquaintance]}` : ''} ·{' '}
        {formatDate(r.createdAt)}
      </p>
      {r.note && <p className="mt-2 leading-relaxed text-ink">&ldquo;{r.note}&rdquo;</p>}
    </div>
  );
}
