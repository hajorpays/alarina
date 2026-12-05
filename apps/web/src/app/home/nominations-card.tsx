'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  NOMINEE_RELATIONSHIPS,
  type CreateNominationResponse,
  type NominationSummary,
  type NominatorVisibleStatus,
  type ShareDetails,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { SharePanel } from '@/components/share-panel';

const STATUS: Record<NominatorVisibleStatus, { label: string; tone: string }> = {
  SENT: { label: 'Invitation sent', tone: 'bg-sand text-ink' },
  RESPONDED: { label: 'Responded', tone: 'bg-sage/15 text-sage' },
  JOINED: { label: 'Joined', tone: 'bg-sage/15 text-sage' },
  EXPIRED: { label: 'Expired', tone: 'bg-line/60 text-ink-soft' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'bg-line/60 text-ink-soft' },
};

export function NominationsCard({
  items,
  onChange,
  limit,
}: {
  items: NominationSummary[];
  onChange: () => void;
  /** Show only the most recent few, with a "Show all" toggle. */
  limit?: number;
}) {
  const [showAll, setShowAll] = useState(false);
  const shown = limit && !showAll ? items.slice(0, limit) : items;
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [share, setShare] = useState<{ id: string; share: ShareDetails; name: string | null }>();

  async function act(id: string, action: 'resend' | 'withdraw') {
    setBusy(`${action}-${id}`);
    setError(undefined);
    try {
      const res = await api<CreateNominationResponse | NominationSummary>(
        `/nominations/${id}/${action}`,
        {
          method: 'POST',
        },
      );
      if ('share' in res && res.share)
        setShare({ id, share: res.share, name: res.nomination.nomineeName });
      onChange();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-title3 font-semibold text-ink">Friends you&apos;ve invited</h2>
          <p className="mt-1 text-subheadline text-ink-soft">
            You won&apos;t see whether someone accepted or declined unless they tell you.
          </p>
        </div>
        <Link
          href="/nominate"
          className="shrink-0 rounded-full px-1 text-subheadline font-semibold text-clay hover:text-clay-deep"
        >
          Invite
        </Link>
      </div>

      {error && (
        <p role="alert" className="mt-4 text-subheadline text-danger">
          {error}
        </p>
      )}

      {items.length === 0 ? (
        <p className="mt-6 rounded-xl bg-sand p-4 text-subheadline text-ink-soft">
          You haven&apos;t invited anyone yet.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {shown.map((n) => (
            <li key={n.id} className="py-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-ink">{n.nomineeName ?? 'A friend'}</p>
                  <p className="text-subheadline text-ink-soft">
                    {NOMINEE_RELATIONSHIPS[n.relationship]} · {formatDate(n.createdAt, false)} ·{' '}
                    {n.channel === 'SMS'
                      ? 'by text'
                      : n.channel === 'EMAIL'
                        ? 'by email'
                        : n.channel === 'LINK'
                          ? 'by link'
                          : 'via WhatsApp'}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-caption font-medium ${STATUS[n.status].tone}`}
                >
                  {STATUS[n.status].label}
                </span>
              </div>
              {n.status === 'SENT' && (
                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-subheadline">
                  <span className="text-ink-soft">Open until {formatDate(n.expiresAt, false)}</span>
                  {n.canResend && (
                    <Button
                      variant="quiet"
                      className="min-h-9"
                      busy={busy === `resend-${n.id}`}
                      onClick={() => void act(n.id, 'resend')}
                    >
                      Resend
                    </Button>
                  )}
                  {!n.canResend && n.resendAvailableAt && (
                    <span className="text-ink-soft">
                      Can resend from {formatDate(n.resendAvailableAt, false)}
                    </span>
                  )}
                  {n.canWithdraw && (
                    <Button
                      variant="quiet"
                      className="min-h-9"
                      busy={busy === `withdraw-${n.id}`}
                      onClick={() => void act(n.id, 'withdraw')}
                    >
                      Withdraw
                    </Button>
                  )}
                </div>
              )}
              {share?.id === n.id && (
                <div className="mt-4">
                  <SharePanel share={share.share} nomineeName={share.name} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {limit && items.length > limit && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="mt-2 min-h-11 text-subheadline font-semibold text-clay hover:text-clay-deep"
        >
          {showAll ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </Card>
  );
}
