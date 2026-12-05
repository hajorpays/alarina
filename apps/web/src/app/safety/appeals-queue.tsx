'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  SAFETY_ACTIONS,
  SAFETY_REASON_CODES,
  type AppealQueueItem,
  type SafetyAction,
  type SafetyReasonCode,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { FormError, UsageNote } from '@/components/form';
import { TableSkeleton } from '@/components/skeleton';

/** Appeals against suspensions (ADR 0020). Opening the list is logged. */
export function AppealsQueue() {
  const [items, setItems] = useState<AppealQueueItem[]>();
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();

  const load = useCallback(async () => {
    try {
      setItems(await api<AppealQueueItem[]>('/admin/appeals'));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, []);

  useEffect(() => {
    if (shown) void load();
  }, [shown, load]);

  async function decide(id: string, decision: 'KEEP' | 'REVERSE') {
    setBusy(`${id}-${decision}`);
    setError(undefined);
    try {
      await api(`/admin/appeals/${id}/decide`, { method: 'POST', body: { decision } });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-2xl text-ink">Appeals</h2>
        <p className="mt-2 text-ink-soft">
          Suspended members can ask once for a decision to be looked at again. A different reviewer
          from the one who made it must decide.
        </p>
      </div>
      {!shown ? (
        <div>
          <Button
            variant="secondary"
            className="min-h-11 px-5 text-subheadline"
            onClick={() => setShown(true)}
          >
            Show appeals
          </Button>
        </div>
      ) : (
        <>
          <UsageNote>
            Reversing a decision reinstates the account and sends the member one discreet text.
            Keeping it changes nothing; they see the outcome next time they try to sign in.
          </UsageNote>
          <FormError message={error} />
          {!items ? (
            !error && <TableSkeleton rows={4} />
          ) : items.length === 0 ? (
            <p className="text-ink-soft">No appeals waiting.</p>
          ) : (
            items.map((a) => (
              <Card key={a.id}>
                <p className="font-medium text-ink">
                  {a.subjectRef} · {SAFETY_ACTIONS[a.action as SafetyAction] ?? a.action}
                </p>
                <p className="text-subheadline text-ink-soft">
                  Decided {formatDate(a.decidedAt)} ·{' '}
                  {SAFETY_REASON_CODES[a.reasonCode as SafetyReasonCode] ?? a.reasonCode} · appealed{' '}
                  {formatDate(a.appealedAt)}
                </p>
                {a.details && <p className="mt-3 whitespace-pre-wrap text-ink">{a.details}</p>}
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button
                    variant="secondary"
                    className="min-h-11 px-5 text-subheadline"
                    busy={busy === `${a.id}-KEEP`}
                    onClick={() => void decide(a.id, 'KEEP')}
                  >
                    Keep the decision
                  </Button>
                  <Button
                    className="min-h-11 px-5 text-subheadline"
                    busy={busy === `${a.id}-REVERSE`}
                    onClick={() => void decide(a.id, 'REVERSE')}
                  >
                    Reverse and reinstate
                  </Button>
                </div>
              </Card>
            ))
          )}
        </>
      )}
    </div>
  );
}
