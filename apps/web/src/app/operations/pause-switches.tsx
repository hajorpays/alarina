'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { PausableSurface, PauseView } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { UsageNote } from '@/components/form';
import { staffError, StaffErrorNote, type StaffError } from '@/components/staff-error';
import { ListSkeleton } from '@/components/skeleton';

/** SUPER_ADMIN / OPERATIONS_ADMIN incident switches (ADR 0020). */
export function PauseSwitches() {
  const router = useRouter();
  const [items, setItems] = useState<PauseView[]>();
  const [error, setError] = useState<StaffError>();
  const [busy, setBusy] = useState<PausableSurface>();

  const load = useCallback(async () => {
    try {
      setItems(await api<PauseView[]>('/admin/pauses'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/operations');
      else setError(staffError(e));
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(p: PauseView) {
    setBusy(p.surface);
    setError(undefined);
    try {
      setItems(
        await api<PauseView[]>(`/admin/pauses/${p.surface}`, {
          method: 'PUT',
          body: { paused: !p.paused },
        }),
      );
    } catch (e) {
      setError(staffError(e));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Pause switches
        </h1>
        <p className="mt-2 text-ink-soft">
          Stop one part of MyAlárinà during an incident, without a deploy. A change takes effect
          within 10 seconds and is logged.
        </p>
      </div>
      <UsageNote>
        Members see “paused for a short while” and nothing else. Reports, blocking, signing out,
        copies of data and account deletion can never be paused. Paused text messages wait and are
        re-checked when sending resumes.
      </UsageNote>
      <StaffErrorNote error={error} returnTo="/operations" />
      {!items
        ? !error && <ListSkeleton title={false} rows={3} />
        : items.map((p) => (
            <Card key={p.surface}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-ink">{p.label}</p>
                  <p className="text-subheadline text-ink-soft">
                    {p.paused ? 'Paused' : 'Running'}
                    {p.updatedAt ? ` · changed ${formatDate(p.updatedAt)}` : ''}
                  </p>
                </div>
                <Button
                  variant={p.paused ? 'primary' : 'secondary'}
                  className="min-h-11 px-5 text-subheadline"
                  busy={busy === p.surface}
                  onClick={() => void toggle(p)}
                >
                  {p.paused ? 'Resume' : 'Pause'}
                </Button>
              </div>
            </Card>
          ))}
    </div>
  );
}
