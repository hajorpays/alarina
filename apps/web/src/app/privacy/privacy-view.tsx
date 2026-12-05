'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  CLIENT_HEADER,
  CLIENT_HEADER_VALUE,
  DELETE_ACCOUNT_CONFIRMATION,
  MAX_PRIVACY_DETAILS,
  PRIVACY_REQUEST_STATUS_LABELS,
  PRIVACY_REQUEST_TYPES,
  type PrivacyRequestView,
  type ReportReceipt,
  REPORT_CATEGORIES,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card, TextField } from '@/components/ui';
import { ChoiceGroup, FormError, UsageNote } from '@/components/form';
import { DevicesCard } from '@/components/devices-card';
import { TextAlertsCard } from './text-alerts-card';

interface ConsentRow {
  type: string;
  status: 'GRANTED' | 'WITHDRAWN';
  grantedAt: string;
  withdrawnAt: string | null;
}

const WITHDRAWABLE: Record<string, { label: string; effect: string }> = {
  MESSAGING: {
    label: 'Messaging',
    effect: 'You will not be able to send messages until you agree again in a conversation.',
  },
  MARKETING_COMMUNICATIONS: {
    label: 'Marketing messages',
    effect: 'We will stop sending you news and offers.',
  },
};

/** NDPA 2023 rights in one place: access, correction, objection, withdrawal and deletion. */
export function PrivacyView() {
  const router = useRouter();
  const [consents, setConsents] = useState<ConsentRow[]>();
  const [requests, setRequests] = useState<PrivacyRequestView[]>([]);
  const [reports, setReports] = useState<ReportReceipt[]>([]);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [reqType, setReqType] = useState<'CORRECTION' | 'OBJECTION'>();
  const [reqDetails, setReqDetails] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const load = useCallback(async () => {
    try {
      const [c, r, rep] = await Promise.all([
        api<ConsentRow[]>('/privacy/consents'),
        api<PrivacyRequestView[]>('/privacy/requests'),
        api<ReportReceipt[]>('/reports/mine'),
      ]);
      setConsents(c);
      setRequests(r);
      setReports(rep);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/privacy');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(undefined);
    setNotice(undefined);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'REAUTH_REQUIRED') {
        setError(e.message);
        router.push('/sign-in?next=/privacy');
        return;
      }
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  const download = () =>
    run('export', async () => {
      const res = await fetch('/api/v1/privacy/export', {
        credentials: 'same-origin',
        headers: { [CLIENT_HEADER]: CLIENT_HEADER_VALUE },
        cache: 'no-store',
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new ApiError(res.status, undefined, body.message ?? 'Please try again later.', {});
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'alarina-my-data.json';
      a.click();
      URL.revokeObjectURL(url);
      setNotice('Your data has been downloaded. Keep the file somewhere private.');
      await load();
    });

  const submitRequest = () =>
    run('request', async () => {
      if (!reqType) throw new ApiError(0, undefined, 'Please choose what you need.', {});
      setRequests(
        await api<PrivacyRequestView[]>('/privacy/requests', {
          method: 'POST',
          body: { type: reqType, details: reqDetails.trim() },
        }),
      );
      setReqType(undefined);
      setReqDetails('');
      setNotice('Request sent. Our team will reply here.');
    });

  const withdraw = (type: string) =>
    run(type, async () => {
      setConsents(
        await api<ConsentRow[]>('/privacy/withdraw-consent', { method: 'POST', body: { type } }),
      );
      setNotice('Done. This permission has been withdrawn.');
    });

  const deleteAccount = () =>
    run('delete', async () => {
      await api('/privacy/delete-account', {
        method: 'POST',
        body: { confirmation: confirmText },
      });
      router.replace('/?deleted=1');
    });

  const active = (type: string) =>
    consents?.some((c) => c.type === type && c.status === 'GRANTED') ?? false;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Your privacy
        </h1>
        <p className="mt-2 text-ink-soft">
          Your rights under the Nigeria Data Protection Act 2023.
        </p>
      </div>
      <FormError message={error} />
      {notice && (
        <p role="status" className="rounded-xl bg-sage/15 p-3 text-subheadline text-ink">
          {notice}
        </p>
      )}

      <Card>
        <h2 className="text-lg font-semibold text-ink">A copy of your data</h2>
        <p className="mt-1 text-subheadline text-ink-soft">
          Everything we hold about you, as a file.
        </p>
        <Button className="mt-4" busy={busy === 'export'} onClick={() => void download()}>
          Download my data
        </Button>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold text-ink">Permissions you can withdraw</h2>
        <p className="mt-1 text-subheadline text-ink-soft">
          Matchmaking, sharing and introduction permissions are managed in your matchmaking
          settings.
        </p>
        <ul className="mt-4 divide-y divide-line">
          {Object.entries(WITHDRAWABLE).map(([type, w]) => (
            <li key={type} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="font-medium text-ink">{w.label}</p>
                <p className="text-subheadline text-ink-soft">
                  {active(type) ? w.effect : 'Not given.'}
                </p>
              </div>
              {active(type) && (
                <Button
                  variant="secondary"
                  className="min-h-11 shrink-0 px-5 text-subheadline"
                  busy={busy === type}
                  onClick={() => void withdraw(type)}
                >
                  Withdraw
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <TextAlertsCard />

      <Card>
        <h2 className="text-lg font-semibold text-ink">Ask us to correct something, or object</h2>
        <div className="mt-4 flex flex-col gap-4">
          <ChoiceGroup
            name="privacy-request"
            legend="What do you need?"
            options={{
              CORRECTION: PRIVACY_REQUEST_TYPES.CORRECTION,
              OBJECTION: PRIVACY_REQUEST_TYPES.OBJECTION,
            }}
            value={reqType}
            onChange={setReqType}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="privacy-details" className="text-subheadline font-medium text-ink">
              Tell us more
            </label>
            <textarea
              id="privacy-details"
              rows={3}
              maxLength={MAX_PRIVACY_DETAILS}
              value={reqDetails}
              onChange={(e) => setReqDetails(e.target.value)}
              className="rounded-2xl border border-line bg-white px-4 py-3 text-body text-ink focus:border-clay focus:outline-none"
            />
          </div>
          <Button
            className="self-start"
            busy={busy === 'request'}
            disabled={!reqType || reqDetails.trim().length < 5}
            onClick={() => void submitRequest()}
          >
            Send request
          </Button>
        </div>
        {requests.length > 0 && (
          <ul className="mt-6 divide-y divide-line border-t border-line">
            {requests.map((r) => (
              <li key={r.id} className="py-3 text-subheadline">
                <p className="font-medium text-ink">
                  {PRIVACY_REQUEST_TYPES[r.type]} · {PRIVACY_REQUEST_STATUS_LABELS[r.status]}
                </p>
                <p className="text-ink-soft">{formatDate(r.createdAt)}</p>
                {r.response && <p className="mt-1 text-ink">Reply: {r.response}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {reports.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">Reports you made</h2>
          <ul className="mt-3 divide-y divide-line">
            {reports.map((r) => (
              <li key={r.id} className="py-3 text-subheadline">
                <p className="font-medium text-ink">{REPORT_CATEGORIES[r.category]}</p>
                <p className="text-ink-soft">
                  {formatDate(r.createdAt)} ·{' '}
                  {r.status === 'REVIEWED' ? 'Reviewed by our safety team' : 'Received'}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <DevicesCard />

      <Card>
        <h2 className="text-lg font-semibold text-ink">Delete your account</h2>
        <p className="mt-1 text-subheadline text-ink-soft">
          This happens straight away and cannot be undone. Your profile, preferences, nominations,
          recommendations and the messages you sent are deleted, and any conversations end. We keep
          a minimal record of consents and any safety reports for up to 12 months where the law
          requires it, then delete that too.
        </p>
        {deleting ? (
          <div className="mt-4 flex flex-col gap-3">
            <TextField
              id="delete-confirm"
              label={`Type ${DELETE_ACCOUNT_CONFIRMATION} to confirm`}
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoComplete="off"
              hint="For your security you may be asked to sign in again first."
            />
            <div className="flex flex-wrap gap-3">
              <Button
                busy={busy === 'delete'}
                disabled={confirmText.trim().toUpperCase() !== DELETE_ACCOUNT_CONFIRMATION}
                onClick={() => void deleteAccount()}
              >
                Delete my account now
              </Button>
              <Button variant="secondary" onClick={() => setDeleting(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="secondary" className="mt-4" onClick={() => setDeleting(true)}>
            Delete my account
          </Button>
        )}
      </Card>

      <UsageNote>
        If you only want a break, you can pause or leave matchmaking instead and keep your account.
      </UsageNote>
    </div>
  );
}
