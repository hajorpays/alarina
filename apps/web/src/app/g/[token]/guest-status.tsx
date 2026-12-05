'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { NominationSummary, NominatorVisibleStatus } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui';
import { FormError } from '@/components/form';
import { formatDate } from '@/lib/format';
import { FormSkeleton } from '@/components/skeleton';

const STATUS: Record<NominatorVisibleStatus, string> = {
  SENT: 'Not answered yet',
  RESPONDED: 'They have responded',
  JOINED: 'They joined, and chose to tell you',
  EXPIRED: 'Expired without an answer',
  WITHDRAWN: 'You withdrew it',
};

/**
 * A guest matchmaker's private view of one invitation (ADR 0030). Like any nominator, they see
 * whether it was answered, never the answer itself.
 */
export function GuestStatus({ token }: { token: string }) {
  const [n, setN] = useState<NominationSummary | 'gone'>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<NominationSummary>(`/guest/nominations/${encodeURIComponent(token)}`)
      .then(setN)
      .catch(() => setN('gone'));
  }, [token]);

  async function withdraw() {
    setError(undefined);
    setBusy(true);
    try {
      setN(
        await api<NominationSummary>(`/guest/nominations/${encodeURIComponent(token)}/withdraw`, {
          method: 'POST',
        }),
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (n === undefined) return <FormSkeleton fields={1} />;
  if (n === 'gone') {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
          Link not found
        </h1>
        <p className="text-ink-soft">This link isn&apos;t valid any more.</p>
        <Link href="/help-a-friend" className="font-semibold text-clay">
          Nominate a friend
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-footnote font-semibold uppercase tracking-wide text-ink-soft">
          Your invitation
        </p>
        <h1 className="mt-1 font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
          {n.nomineeName ?? 'Your friend'}
        </h1>
        <p className="mt-2 text-ink-soft">Sent {formatDate(n.createdAt, false)}</p>
      </div>
      <p role="status" className="rounded-2xl bg-sand p-4 text-body font-medium text-ink">
        {STATUS[n.status]}
      </p>
      <FormError message={error} />
      {n.canWithdraw && (
        <Button variant="secondary" busy={busy} onClick={() => void withdraw()}>
          Withdraw invitation
        </Button>
      )}
      <Link href="/help-a-friend" className="text-center text-subheadline font-semibold text-clay">
        Nominate someone else
      </Link>
    </div>
  );
}
