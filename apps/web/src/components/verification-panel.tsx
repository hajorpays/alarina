'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  type MockVerificationOutcome,
  type VerificationStarted,
  type VerificationStatus,
  type VerificationView,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button } from '@/components/ui';
import { Checkbox, FormError, UsageNote } from '@/components/form';
import { FormSkeleton } from '@/components/skeleton';

const STATUS_LABEL: Record<VerificationStatus, string> = {
  NOT_STARTED: 'Not started',
  PENDING: 'Waiting for the result',
  VERIFIED: 'Verified',
  FAILED: 'Not verified',
  EXPIRED: 'Expired',
  REQUIRES_REVIEW: 'Being reviewed',
};

const MOCK_OPTIONS: { outcome: MockVerificationOutcome; label: string }[] = [
  { outcome: 'MATCH', label: 'ID and selfie match' },
  { outcome: 'DOB_MISMATCH', label: 'Different date of birth on the ID' },
  { outcome: 'UNDER_18', label: 'ID shows under 18' },
  { outcome: 'NO_MATCH', label: 'No match' },
  { outcome: 'INCONCLUSIVE', label: 'Provider unsure' },
];

/**
 * The person's own identity verification (ADR 0014). Buttons are type="button" so the panel can
 * sit inside an onboarding form.
 */
export function VerificationPanel({ onChange }: { onChange?: (v: VerificationView) => void }) {
  const [view, setView] = useState<VerificationView>();
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    try {
      const v = await api<VerificationView>('/verification/status');
      setView(v);
      onChange?.(v);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [onChange]);

  useEffect(() => {
    void load();
  }, [load]);

  async function start() {
    setBusy('start');
    setError(undefined);
    try {
      const res = await api<VerificationStarted>('/verification/start', {
        method: 'POST',
        body: { consent: true },
      });
      // A real provider hosts the NIN and selfie steps; we never see either.
      if (res.redirectUrl) {
        window.location.assign(res.redirectUrl);
        return;
      }
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  async function simulate(outcome: MockVerificationOutcome) {
    setBusy(outcome);
    setError(undefined);
    try {
      const v = await api<VerificationView>('/dev/verification/simulate', {
        method: 'POST',
        body: { outcome },
      });
      setView(v);
      onChange?.(v);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  if (!view) {
    return error ? <FormError message={error} /> : <FormSkeleton fields={2} />;
  }

  const startable = view.canStart && view.status !== 'PENDING';
  const restartable = view.canStart && view.status === 'PENDING';

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[24px] glass p-5" aria-live="polite">
        <p className="text-subheadline text-ink-soft">Status</p>
        <p className="mt-1 font-medium text-ink">{STATUS_LABEL[view.status]}</p>
        <p className="mt-1 text-subheadline text-ink-soft">{view.message}</p>
        {view.validUntil && (
          <p className="mt-1 text-subheadline text-ink-soft">
            Valid until {formatDate(view.validUntil)}.
          </p>
        )}
      </div>
      <FormError message={error} />

      {(startable || restartable) && (
        <div className="flex flex-col gap-4">
          <UsageNote>
            You&apos;ll enter your NIN and take a live selfie on our partner&apos;s secure page. We
            receive only the result, never your NIN or photos. It confirms who you are, not your
            character.
          </UsageNote>
          <Checkbox id="verify-consent" checked={consent} onChange={setConsent}>
            I agree to my identity being checked against the national identity record for this
            purpose.
          </Checkbox>
          <Button
            type="button"
            busy={busy === 'start'}
            disabled={!consent}
            onClick={() => void start()}
          >
            {restartable ? 'Start again' : 'Verify my identity'}
          </Button>
          <p className="text-caption text-ink-soft">
            {view.attemptsRemaining} attempt{view.attemptsRemaining === 1 ? '' : 's'} left this
            month.
          </p>
        </div>
      )}

      {view.mock && view.status === 'PENDING' && (
        <div className="rounded-2xl border border-dashed border-clay p-4">
          <p className="text-subheadline font-semibold text-ink">
            Development mock — no real check happens
          </p>
          <p className="mt-1 text-subheadline text-ink-soft">
            Choose what the provider would return. This panel exists only in development.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {MOCK_OPTIONS.map((o) => (
              <Button
                key={o.outcome}
                type="button"
                variant="secondary"
                className="min-h-11 px-4 text-subheadline"
                busy={busy === o.outcome}
                onClick={() => void simulate(o.outcome)}
              >
                {o.label}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
