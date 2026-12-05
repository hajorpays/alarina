'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  TRUST_PERMISSIONS,
  type RecommenderVisibleStatus,
  type TrustedByEntry,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button, Card } from '@/components/ui';

const REC_STATUS: Record<RecommenderVisibleStatus, string> = {
  SENT: 'Recommendation sent',
  RESPONDED: 'They have seen your recommendation',
  WITHDRAWN: 'Recommendation withdrawn',
};

export function TrustedByCard({
  entries,
  onChange,
}: {
  entries: TrustedByEntry[];
  onChange: () => void;
}) {
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  if (entries.length === 0) return null;

  async function withdraw(id: string) {
    setBusy(id);
    setError(undefined);
    try {
      await api(`/recommendations/${id}/revoke`, { method: 'POST' });
      onChange();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold text-ink">Friends who trust you</h2>
      {error && (
        <p role="alert" className="mt-2 text-subheadline text-danger">
          {error}
        </p>
      )}
      <ul className="mt-3 divide-y divide-line">
        {entries.map((e) => {
          const rec = e.recommendation;
          const canWrite = !rec || rec.status === 'WITHDRAWN';
          return (
            <li key={e.id} className="flex flex-col gap-2 py-3">
              <div className="flex items-center justify-between gap-4">
                <p className="font-medium text-ink">{e.name}</p>
                <p className="text-subheadline text-ink-soft">
                  {TRUST_PERMISSIONS[e.permission].label}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-subheadline">
                {rec && <span className="text-ink-soft">{REC_STATUS[rec.status]}</span>}
                {canWrite ? (
                  <Link
                    href={`/recommend/${e.id}`}
                    className="font-medium text-clay underline-offset-4 hover:underline"
                  >
                    Write a recommendation
                  </Link>
                ) : (
                  <Button
                    variant="quiet"
                    className="min-h-0 text-subheadline"
                    busy={busy === rec.id}
                    onClick={() => void withdraw(rec.id)}
                  >
                    Withdraw it
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-subheadline text-ink-soft">
        Please keep their participation private.
      </p>
    </Card>
  );
}
