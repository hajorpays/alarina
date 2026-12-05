'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { SessionSummary } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from './ui';
import { LinesSkeleton } from '@/components/skeleton';

/** Where you are signed in, with sign-out per device or everywhere. Lives on the privacy page. */
export function DevicesCard() {
  const router = useRouter();
  const [sessions, setSessions] = useState<SessionSummary[]>();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    try {
      setSessions(await api<SessionSummary[]>('/auth/sessions'));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, fn: () => Promise<unknown>, after: () => void) {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
      after();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold text-ink">Signed-in devices</h2>
      <p className="mt-1 text-subheadline text-ink-soft">
        If you don&apos;t recognise a device, sign it out.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-subheadline text-danger">
          {error}
        </p>
      )}
      {!sessions ? (
        <LinesSkeleton />
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="font-medium text-ink">
                  {s.deviceLabel ?? 'Unknown device'}
                  {s.current && (
                    <span className="ml-2 rounded-full bg-sage/15 px-2 py-0.5 text-caption font-semibold text-sage">
                      This device
                    </span>
                  )}
                </p>
                <p className="text-subheadline text-ink-soft">
                  Last active {formatDate(s.lastSeenAt)}
                </p>
              </div>
              {!s.current && (
                <Button
                  variant="quiet"
                  busy={busy === s.id}
                  onClick={() =>
                    void run(
                      s.id,
                      () => api(`/auth/sessions/${s.id}`, { method: 'DELETE' }),
                      () => void load(),
                    )
                  }
                >
                  Sign out
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          variant="secondary"
          busy={busy === 'logout'}
          onClick={() =>
            void run(
              'logout',
              () => api('/auth/logout', { method: 'POST' }),
              () => router.replace('/'),
            )
          }
        >
          Sign out
        </Button>
        <Button
          variant="secondary"
          busy={busy === 'logout-all'}
          onClick={() =>
            void run(
              'logout-all',
              () => api('/auth/logout-all', { method: 'POST' }),
              () => router.replace('/'),
            )
          }
        >
          Sign out of all devices
        </Button>
        <Link
          href="/sign-in?mode=reset"
          className="inline-flex min-h-12 items-center justify-center px-2 text-subheadline font-semibold text-clay underline-offset-4 hover:underline"
        >
          Set or change password
        </Link>
      </div>
    </Card>
  );
}
