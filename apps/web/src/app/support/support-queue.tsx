'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  MAX_PRIVACY_DETAILS,
  PRIVACY_REQUEST_STATUS_LABELS,
  PRIVACY_REQUEST_TYPES,
  type PrivacyRequestAdminView,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { FormError, UsageNote } from '@/components/form';
import { TableSkeleton } from '@/components/skeleton';

type Next = 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED';

/** SUPPORT_AGENT queue for correction and objection requests. */
export function SupportQueue() {
  const router = useRouter();
  const [scope, setScope] = useState<'OPEN' | 'CLOSED'>('OPEN');
  const [items, setItems] = useState<PrivacyRequestAdminView[]>();
  const [reply, setReply] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();

  const load = useCallback(async () => {
    try {
      setItems(await api<PrivacyRequestAdminView[]>(`/admin/privacy-requests?status=${scope}`));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/support');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router, scope]);

  useEffect(() => {
    void load();
  }, [load]);

  async function update(id: string, status: Next) {
    setBusy(`${id}-${status}`);
    setError(undefined);
    try {
      await api(`/admin/privacy-requests/${id}`, {
        method: 'PATCH',
        body: { status, response: reply[id]?.trim() || undefined },
      });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Privacy requests
        </h1>
        <p className="mt-2 text-ink-soft">
          Corrections and objections from members. Copies of data and deletions are self-serve and
          don&apos;t appear here. Every view and update is logged.
        </p>
      </div>
      <div className="flex gap-3" role="tablist">
        {(['OPEN', 'CLOSED'] as const).map((s) => (
          <Button
            key={s}
            role="tab"
            aria-selected={scope === s}
            variant={scope === s ? 'primary' : 'secondary'}
            className="min-h-11 px-5 text-subheadline"
            onClick={() => {
              setItems(undefined);
              setScope(s);
            }}
          >
            {s === 'OPEN' ? 'Open' : 'Closed'}
          </Button>
        ))}
      </div>
      <FormError message={error} />

      {!items ? (
        !error && <TableSkeleton />
      ) : items.length === 0 ? (
        <p className="text-ink-soft">Nothing here.</p>
      ) : (
        items.map((r) => (
          <Card key={r.id}>
            <p className="font-medium text-ink">
              {PRIVACY_REQUEST_TYPES[r.type]} · {PRIVACY_REQUEST_STATUS_LABELS[r.status]}
            </p>
            <p className="text-subheadline text-ink-soft">
              {r.requesterName ?? 'Member'} · {r.requesterPhoneMasked} · {formatDate(r.createdAt)}
            </p>
            {r.details && <p className="mt-3 whitespace-pre-wrap text-ink">{r.details}</p>}
            {r.response && (
              <p className="mt-2 text-subheadline text-ink-soft">Reply: {r.response}</p>
            )}
            {scope === 'OPEN' && (
              <div className="mt-4 flex flex-col gap-3">
                <label htmlFor={`reply-${r.id}`} className="text-subheadline font-medium text-ink">
                  Reply to the member
                </label>
                <textarea
                  id={`reply-${r.id}`}
                  rows={2}
                  maxLength={MAX_PRIVACY_DETAILS}
                  value={reply[r.id] ?? ''}
                  onChange={(e) => setReply((s) => ({ ...s, [r.id]: e.target.value }))}
                  className="rounded-2xl border border-line bg-white px-4 py-3 text-body text-ink focus:border-clay focus:outline-none"
                />
                <div className="flex flex-wrap gap-3">
                  {r.status === 'RECEIVED' && (
                    <Button
                      variant="secondary"
                      className="min-h-11 px-5 text-subheadline"
                      busy={busy === `${r.id}-IN_PROGRESS`}
                      onClick={() => void update(r.id, 'IN_PROGRESS')}
                    >
                      Mark in progress
                    </Button>
                  )}
                  <Button
                    className="min-h-11 px-5 text-subheadline"
                    busy={busy === `${r.id}-COMPLETED`}
                    onClick={() => void update(r.id, 'COMPLETED')}
                  >
                    Complete
                  </Button>
                  <Button
                    variant="secondary"
                    className="min-h-11 px-5 text-subheadline"
                    busy={busy === `${r.id}-REJECTED`}
                    disabled={!reply[r.id]?.trim()}
                    onClick={() => void update(r.id, 'REJECTED')}
                  >
                    Close with explanation
                  </Button>
                </div>
              </div>
            )}
          </Card>
        ))
      )}
      <UsageNote>
        You can&apos;t handle your own request. Make corrections through the normal admin tools;
        never ask members to send identity documents here.
      </UsageNote>
    </div>
  );
}
