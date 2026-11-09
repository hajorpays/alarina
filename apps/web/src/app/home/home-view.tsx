'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { isAdminRole, type MeResponse, type SessionSummary } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button, Card, SiteHeader } from '@/components/ui';

const ROLE_LABELS: Record<string, string> = {
  MATCHMAKER: 'Matchmaker',
  PARTICIPANT: 'Participant',
  SUPER_ADMIN: 'Super admin',
  OPERATIONS_ADMIN: 'Operations admin',
  VERIFICATION_REVIEWER: 'Verification reviewer',
  SAFETY_REVIEWER: 'Safety reviewer',
  SUPPORT_AGENT: 'Support agent',
  ANALYST: 'Analyst',
};

export function HomeView() {
  const router = useRouter();
  const [me, setMe] = useState<MeResponse>();
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();

  const load = useCallback(async () => {
    try {
      const [m, s] = await Promise.all([
        api<MeResponse>('/auth/me'),
        api<SessionSummary[]>('/auth/sessions'),
      ]);
      setMe(m);
      setSessions(s);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router]);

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

  const signOut = () =>
    run(
      'logout',
      () => api('/auth/logout', { method: 'POST' }),
      () => router.replace('/'),
    );
  const signOutAll = () =>
    run(
      'logout-all',
      () => api('/auth/logout-all', { method: 'POST' }),
      () => router.replace('/'),
    );
  const revoke = (id: string) =>
    run(
      id,
      () => api(`/auth/sessions/${id}`, { method: 'DELETE' }),
      () => void load(),
    );

  if (!me) {
    return (
      <>
        <SiteHeader />
        <main className="mx-auto max-w-2xl px-4 py-12" aria-busy="true">
          {error ? (
            <p role="alert" className="text-danger">
              {error}
            </p>
          ) : (
            <p className="text-ink-soft">Loading your account…</p>
          )}
        </main>
      </>
    );
  }

  const memberRoles = me.roles.filter((r) => !isAdminRole(r));
  const adminRoles = me.roles.filter((r) => isAdminRole(r));

  return (
    <>
      <SiteHeader
        right={
          <Button
            variant="secondary"
            className="min-h-11 px-5 text-sm"
            busy={busy === 'logout'}
            onClick={() => void signOut()}
          >
            Sign out
          </Button>
        }
      />
      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 pb-16 pt-4">
        <div>
          <h1 className="font-display text-3xl text-ink">
            Welcome{me.preferredName ? `, ${me.preferredName}` : ''}.
          </h1>
          <p className="mt-2 text-ink-soft">
            Your account is private. Nobody can see that you have joined Alárinà.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">
            {error}
          </p>
        )}

        <Card>
          <h2 className="text-lg font-semibold text-ink">Your account</h2>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="text-ink-soft">Phone</dt>
            <dd className="font-medium">{me.phoneMasked} · verified</dd>
            <dt className="text-ink-soft">You can act as</dt>
            <dd className="font-medium">{memberRoles.map((r) => ROLE_LABELS[r]).join(', ')}</dd>
            {adminRoles.length > 0 && (
              <>
                <dt className="text-ink-soft">Admin access</dt>
                <dd className="font-medium">{adminRoles.map((r) => ROLE_LABELS[r]).join(', ')}</dd>
              </>
            )}
          </dl>
          <p className="mt-5 rounded-xl bg-sand p-4 text-sm leading-relaxed text-ink-soft">
            Nominating friends and private matchmaking are being prepared for the Lagos pilot.
            Joining matchmaking yourself will always be a separate choice that only you can make.
          </p>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold text-ink">Signed-in devices</h2>
          <ul className="mt-4 divide-y divide-line">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="font-medium text-ink">
                    {s.deviceLabel ?? 'Unknown device'}
                    {s.current && (
                      <span className="ml-2 rounded-full bg-sage/15 px-2 py-0.5 text-xs text-sage">
                        This device
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-ink-soft">Last active {formatDate(s.lastSeenAt)}</p>
                </div>
                {!s.current && (
                  <Button variant="quiet" busy={busy === s.id} onClick={() => void revoke(s.id)}>
                    Sign out
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <Button
            variant="secondary"
            className="mt-4 w-full sm:w-auto"
            busy={busy === 'logout-all'}
            onClick={() => void signOutAll()}
          >
            Sign out of all devices
          </Button>
        </Card>
      </main>
    </>
  );
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Lagos',
  }).format(new Date(iso));
}
