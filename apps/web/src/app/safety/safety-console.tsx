'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  ACCESS_PURPOSES,
  REPORT_CATEGORIES,
  SAFETY_ACTIONS,
  SAFETY_REASON_CODES,
  type AccessPurpose,
  type SafetyAction,
  type SafetyCaseView,
  type SafetyQueueItem,
  type SafetyReasonCode,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { FormError, SelectField, UsageNote } from '@/components/form';
import { TableSkeleton } from '@/components/skeleton';

/** SAFETY_REVIEWER console. Pseudonymous; content is visible only once a case is opened with a purpose. */
export function SafetyConsole() {
  const router = useRouter();
  const [scope, setScope] = useState<'OPEN' | 'RESOLVED'>('OPEN');
  const [items, setItems] = useState<SafetyQueueItem[]>();
  const [opened, setOpened] = useState<SafetyCaseView>();
  const [purpose, setPurpose] = useState<AccessPurpose | ''>('');
  const [action, setAction] = useState<SafetyAction | ''>('');
  const [reason, setReason] = useState<SafetyReasonCode | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();

  const load = useCallback(async () => {
    try {
      setItems(await api<SafetyQueueItem[]>(`/admin/reports?status=${scope}`));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/safety');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router, scope]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  const open = (id: string) =>
    run(`open-${id}`, async () => {
      if (!purpose) throw new ApiError(0, undefined, 'Choose why you are opening this case.', {});
      setOpened(
        await api<SafetyCaseView>(`/admin/reports/${id}/open`, {
          method: 'POST',
          body: { purpose },
        }),
      );
      setAction('');
      setReason('');
      setNote('');
    });

  const resolve = () =>
    run('resolve', async () => {
      if (!opened || !action || !reason) return;
      setOpened(
        await api<SafetyCaseView>(`/admin/reports/${opened.id}/resolve`, {
          method: 'POST',
          body: { action, reasonCode: reason, note: note.trim() || undefined },
        }),
      );
      await load();
    });

  const reinstate = () =>
    run('reinstate', async () => {
      if (!opened || !reason) return;
      await api('/admin/safety/reinstate', {
        method: 'POST',
        body: { subjectRef: opened.subjectRef, reasonCode: reason },
      });
      setOpened(undefined);
      await load();
    });

  if (opened) {
    const c = opened;
    return (
      <div className="flex flex-col gap-6">
        <div>
          <Button variant="quiet" onClick={() => setOpened(undefined)}>
            ← Back to the queue
          </Button>
          <h1 className="mt-2 font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
            {REPORT_CATEGORIES[c.category]}
          </h1>
          <p className="mt-2 text-ink-soft">
            Person {c.subjectRef} · reported {formatDate(c.createdAt)} · {c.reportsAgainstSubject}{' '}
            report{c.reportsAgainstSubject === 1 ? '' : 's'} in total
          </p>
        </div>
        <FormError message={error} />

        <Card>
          <h2 className="text-lg font-semibold text-ink">What the reporter told us</h2>
          <p className="mt-2 whitespace-pre-wrap text-ink">{c.details ?? 'No details given.'}</p>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold text-ink">
            Messages shared with the report ({c.evidence.length})
          </h2>
          {c.evidence.length === 0 ? (
            <p className="mt-2 text-subheadline text-ink-soft">None — they had not messaged.</p>
          ) : (
            <ol className="mt-3 flex flex-col gap-2">
              {c.evidence.map((m, i) => (
                <li
                  key={i}
                  className={`rounded-xl p-3 text-subheadline ${m.from === 'REPORTED' ? 'bg-clay/10' : 'bg-sand'}`}
                >
                  <p className="text-caption font-medium text-ink-soft">
                    {m.from === 'REPORTED' ? 'Reported person' : 'Reporter'} ·{' '}
                    {formatDate(m.sentAt)}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-ink">{m.text}</p>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card>
          <h2 className="text-lg font-semibold text-ink">About person {c.subjectRef}</h2>
          <dl className="mt-3 grid gap-2 text-subheadline sm:grid-cols-[11rem_1fr]">
            <dt className="text-ink-soft">Account</dt>
            <dd>
              {c.subject.accountStatus}
              {c.subject.restrictedFromMatching ? ' · removed from matching' : ''}
            </dd>
            <dt className="text-ink-soft">Member since</dt>
            <dd>{formatDate(c.subject.memberSince, false)}</dd>
            <dt className="text-ink-soft">Identity verified</dt>
            <dd>{c.subject.identityVerified ? 'Yes' : 'No'}</dd>
            <dt className="text-ink-soft">Previous decisions</dt>
            <dd>
              {c.subject.previousActions.length === 0
                ? 'None'
                : c.subject.previousActions
                    .map(
                      (a) =>
                        `${a.action === 'REINSTATED' ? 'Reinstated' : SAFETY_ACTIONS[a.action]} (${formatDate(a.createdAt, false)})`,
                    )
                    .join('; ')}
            </dd>
          </dl>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold text-ink">Decision</h2>
          {c.resolution ? (
            <p className="mt-2 text-ink">
              {SAFETY_ACTIONS[c.resolution.action]} —{' '}
              {SAFETY_REASON_CODES[c.resolution.reasonCode as SafetyReasonCode] ??
                c.resolution.reasonCode}{' '}
              ({formatDate(c.resolution.resolvedAt)})
            </p>
          ) : null}
          <div className="mt-4 flex flex-col gap-4">
            {!c.resolution && (
              <SelectField
                id="safety-action"
                label="Action"
                value={action}
                onChange={(v) => setAction(v as SafetyAction | '')}
              >
                <option value="">Choose…</option>
                {(Object.keys(SAFETY_ACTIONS) as SafetyAction[]).map((k) => (
                  <option key={k} value={k}>
                    {SAFETY_ACTIONS[k]}
                  </option>
                ))}
              </SelectField>
            )}
            <SelectField
              id="safety-reason"
              label="Reason"
              value={reason}
              onChange={(v) => setReason(v as SafetyReasonCode | '')}
            >
              <option value="">Choose…</option>
              {(Object.keys(SAFETY_REASON_CODES) as SafetyReasonCode[]).map((k) => (
                <option key={k} value={k}>
                  {SAFETY_REASON_CODES[k]}
                </option>
              ))}
            </SelectField>
            {!c.resolution && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="safety-note" className="text-subheadline font-medium text-ink">
                  Private note <span className="font-normal text-ink-soft">(optional)</span>
                </label>
                <textarea
                  id="safety-note"
                  rows={3}
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="rounded-2xl border border-line bg-white px-4 py-3 text-body text-ink focus:border-clay focus:outline-none"
                />
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              {!c.resolution && (
                <Button
                  busy={busy === 'resolve'}
                  disabled={!action || !reason}
                  onClick={() => void resolve()}
                >
                  Record decision
                </Button>
              )}
              {(c.subject.accountStatus === 'SUSPENDED' || c.subject.restrictedFromMatching) && (
                <Button
                  variant="secondary"
                  busy={busy === 'reinstate'}
                  disabled={!reason}
                  onClick={() => void reinstate()}
                >
                  Reinstate this person
                </Button>
              )}
            </div>
          </div>
        </Card>
        <UsageNote>
          Suspension signs the person out everywhere and closes their introductions and
          conversations. Removal from matching stops new introductions but leaves existing
          conversations. Neither person is told who reported or what was decided.
        </UsageNote>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Safety review
        </h1>
        <p className="mt-2 text-ink-soft">
          Reports from participants. People are shown only by a reference. Opening a case shows what
          the reporter shared and is logged with your reason.
        </p>
      </div>
      <div className="flex gap-3" role="tablist">
        {(['OPEN', 'RESOLVED'] as const).map((s) => (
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
            {s === 'OPEN' ? 'Open' : 'Decided'}
          </Button>
        ))}
      </div>
      <SelectField
        id="access-purpose"
        label="Why are you opening cases?"
        value={purpose}
        onChange={(v) => setPurpose(v as AccessPurpose | '')}
        hint="Recorded in the audit log with every case you open."
      >
        <option value="">Choose…</option>
        {(Object.keys(ACCESS_PURPOSES) as AccessPurpose[]).map((k) => (
          <option key={k} value={k}>
            {ACCESS_PURPOSES[k]}
          </option>
        ))}
      </SelectField>
      <FormError message={error} />

      {!items ? (
        !error && <TableSkeleton />
      ) : items.length === 0 ? (
        <p className="text-ink-soft">Nothing here.</p>
      ) : (
        items.map((r) => (
          <Card key={r.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium text-ink">{REPORT_CATEGORIES[r.category]}</p>
                <p className="text-subheadline text-ink-soft">
                  Person {r.subjectRef} · {r.reportsAgainstSubject} report
                  {r.reportsAgainstSubject === 1 ? '' : 's'} · {formatDate(r.createdAt)}
                </p>
                <p className="text-subheadline text-ink-soft">
                  {r.status === 'IN_REVIEW' ? 'In review · ' : ''}
                  {r.hasDetails ? 'Has details · ' : ''}
                  {r.evidenceMessages} message{r.evidenceMessages === 1 ? '' : 's'} shared
                  {r.legalHold ? ' · legal hold' : ''}
                </p>
              </div>
              <Button
                variant="secondary"
                className="min-h-11 px-5 text-subheadline"
                busy={busy === `open-${r.id}`}
                disabled={!purpose}
                onClick={() => void open(r.id)}
              >
                Open case
              </Button>
            </div>
          </Card>
        ))
      )}
    </div>
  );
}
