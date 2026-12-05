'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  REVIEW_DECISION_REASONS,
  REVIEW_REASONS,
  type ReviewDecisionReason,
  type VerificationCase,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { FormError, SelectField, UsageNote } from '@/components/form';
import { TableSkeleton } from '@/components/skeleton';

const REASON_KEYS = Object.keys(REVIEW_DECISION_REASONS) as ReviewDecisionReason[];

/** VERIFICATION_REVIEWER queue. Pseudonymous cases; evidence is inspected in the provider portal. */
export function ReviewQueue() {
  const router = useRouter();
  const [scope, setScope] = useState<'OPEN' | 'DECIDED'>('OPEN');
  const [cases, setCases] = useState<VerificationCase[]>();
  const [choice, setChoice] = useState<Record<string, ReviewDecisionReason | ''>>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();

  const load = useCallback(async () => {
    try {
      setCases(await api<VerificationCase[]>(`/admin/verifications?scope=${scope}`));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/review');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router, scope]);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(id: string) {
    const reason = choice[id];
    if (!reason) return;
    setBusy(id);
    setError(undefined);
    try {
      await api(`/admin/verifications/${id}/decision`, { method: 'POST', body: { reason } });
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
          Verification review
        </h1>
        <p className="mt-2 text-ink-soft">
          Cases the provider could not settle on its own. Look each reference up in the
          provider&apos;s portal; nothing here identifies the person. Every view and decision is
          logged.
        </p>
      </div>
      <div className="flex gap-3" role="tablist">
        {(['OPEN', 'DECIDED'] as const).map((s) => (
          <Button
            key={s}
            role="tab"
            aria-selected={scope === s}
            variant={scope === s ? 'primary' : 'secondary'}
            className="min-h-11 px-5 text-subheadline"
            onClick={() => {
              setCases(undefined);
              setScope(s);
            }}
          >
            {s === 'OPEN' ? 'Awaiting review' : 'Decided (30 days)'}
          </Button>
        ))}
      </div>
      <FormError message={error} />

      {!cases ? (
        !error && <TableSkeleton />
      ) : cases.length === 0 ? (
        <p className="text-ink-soft">Nothing here.</p>
      ) : (
        cases.map((c) => (
          <Card key={c.id}>
            <p className="font-medium text-ink">
              {c.reason ? REVIEW_REASONS[c.reason] : 'Provider result'}
            </p>
            <dl className="mt-3 grid gap-2 text-subheadline sm:grid-cols-[11rem_1fr]">
              <dt className="text-ink-soft">Case</dt>
              <dd className="break-all font-mono text-caption">{c.id}</dd>
              <dt className="text-ink-soft">Provider reference</dt>
              <dd className="break-all font-mono text-caption">
                {c.provider} · {c.providerRef}
              </dd>
              <dt className="text-ink-soft">Result code</dt>
              <dd>{c.resultCode ?? '—'}</dd>
              <dt className="text-ink-soft">Date of birth matched</dt>
              <dd>{c.dobMatches === null ? 'Not returned' : c.dobMatches ? 'Yes' : 'No'}</dd>
              <dt className="text-ink-soft">Selfie matched</dt>
              <dd>{c.selfieVerified ? 'Yes' : 'No'}</dd>
              {c.duplicateOf.length > 0 && (
                <>
                  <dt className="text-ink-soft">Same ID as case</dt>
                  <dd className="break-all font-mono text-caption">{c.duplicateOf.join(', ')}</dd>
                </>
              )}
              <dt className="text-ink-soft">Submitted</dt>
              <dd>{formatDate(c.startedAt)}</dd>
              {c.decision && (
                <>
                  <dt className="text-ink-soft">Decision</dt>
                  <dd>
                    {c.decision === 'APPROVED' ? 'Approved' : 'Rejected'} —{' '}
                    {c.decisionReason ? REVIEW_DECISION_REASONS[c.decisionReason].label : ''}
                    {c.reviewedAt ? ` (${formatDate(c.reviewedAt)})` : ''}
                  </dd>
                </>
              )}
            </dl>
            {scope === 'OPEN' && (
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <SelectField
                    id={`reason-${c.id}`}
                    label="Decision"
                    value={choice[c.id] ?? ''}
                    onChange={(v) =>
                      setChoice((s) => ({ ...s, [c.id]: v as ReviewDecisionReason | '' }))
                    }
                  >
                    <option value="">Choose…</option>
                    {REASON_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {REVIEW_DECISION_REASONS[k].decision === 'APPROVED' ? 'Approve' : 'Reject'}:{' '}
                        {REVIEW_DECISION_REASONS[k].label}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <Button
                  busy={busy === c.id}
                  disabled={!choice[c.id]}
                  onClick={() => void decide(c.id)}
                >
                  Record decision
                </Button>
              </div>
            )}
          </Card>
        ))
      )}
      <UsageNote>
        A rejection never suspends anyone automatically; it only means the person is not verified.
        Safety concerns go to the safety team.
      </UsageNote>
    </div>
  );
}
