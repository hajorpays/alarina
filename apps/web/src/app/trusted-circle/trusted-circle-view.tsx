'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  TRUST_PERMISSIONS,
  type TrustedCircleView,
  type TrustInviteCreated,
  type TrustPermission,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { ChoiceGroup, FormError, SelectField, UsageNote } from '@/components/form';
import { ListSkeleton } from '@/components/skeleton';

const PERMISSION_OPTIONS = (Object.keys(TRUST_PERMISSIONS) as TrustPermission[]).map((k) => ({
  value: k,
  label: TRUST_PERMISSIONS[k].label,
  description: TRUST_PERMISSIONS[k].description,
}));

export function TrustedCircleManager() {
  const router = useRouter();
  const [view, setView] = useState<TrustedCircleView>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [permission, setPermission] = useState<TrustPermission>('RECOMMENDER');
  const [created, setCreated] = useState<TrustInviteCreated>();
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      setView(await api<TrustedCircleView>('/trusted-circle'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401)
        router.replace('/sign-in?next=/trusted-circle');
      else if (e instanceof ApiError && e.code === 'PARTICIPATION_NOT_STARTED')
        router.replace('/join');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  if (!view) {
    return error ? <FormError message={error} /> : <ListSkeleton rows={3} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Your trusted circle
        </h1>
        <p className="mt-2 text-ink-soft">
          They see your name and the permission you give, never your answers or conversations.
        </p>
      </div>
      <FormError message={error} />

      <Card>
        <h2 className="text-lg font-semibold text-ink">In your circle</h2>
        {view.members.length === 0 ? (
          <p className="mt-2 text-subheadline text-ink-soft">No one yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {view.members.map((m) => (
              <li
                key={m.id}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-end sm:justify-between"
              >
                <div className="flex-1">
                  <p className="font-medium text-ink">{m.name}</p>
                  <p className="text-subheadline text-ink-soft">Since {formatDate(m.since)}</p>
                  <div className="mt-2 max-w-xs">
                    <SelectField
                      id={`perm-${m.id}`}
                      label="Permission"
                      value={m.permission}
                      onChange={(v) =>
                        void run(m.id, () =>
                          api(`/trusted-circle/${m.id}`, {
                            method: 'PATCH',
                            body: { permission: v },
                          }),
                        )
                      }
                    >
                      {PERMISSION_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                </div>
                <Button
                  variant="quiet"
                  busy={busy === `rm-${m.id}`}
                  onClick={() =>
                    void run(`rm-${m.id}`, () =>
                      api(`/trusted-circle/${m.id}`, { method: 'DELETE' }),
                    )
                  }
                >
                  Remove now
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {view.suggestions.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">People who invited you</h2>
          <ul className="mt-3 divide-y divide-line">
            {view.suggestions.map((s) => (
              <li key={s.invitationId} className="flex items-center justify-between gap-4 py-3">
                <p className="font-medium text-ink">{s.name}</p>
                <Button
                  variant="secondary"
                  busy={busy === s.invitationId}
                  onClick={() =>
                    void run(s.invitationId, () =>
                      api('/trusted-circle/from-invitation', {
                        method: 'POST',
                        body: { invitationId: s.invitationId, permission: 'RECOMMENDER' },
                      }),
                    )
                  }
                >
                  Add as recommender
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="text-lg font-semibold text-ink">Add someone</h2>
        {created ? (
          <div className="mt-3 flex flex-col gap-3">
            <p className="text-subheadline text-ink-soft">
              Send this private link to your friend. It works once, for{' '}
              {Math.round((new Date(created.invite.expiresAt).getTime() - Date.now()) / 86_400_000)}{' '}
              days. We don&apos;t keep a copy, so share it now.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <a
                href={created.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-6 text-subheadline font-semibold text-snow shadow-[0_6px_16px_-6px_rgb(20_33_61/0.6)] transition-transform hover:bg-indigo-soft active:scale-[0.97]"
              >
                Open WhatsApp
              </a>
              <Button
                variant="secondary"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(created.message)
                    .then(() => setCopied(true))
                    .catch(() => setCopied(false))
                }
              >
                {copied ? 'Copied' : 'Copy message'}
              </Button>
            </div>
            <p className="break-all text-caption text-ink-soft">{created.link}</p>
            <Button variant="quiet" onClick={() => setCreated(undefined)}>
              Done
            </Button>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-4">
            <ChoiceGroup
              name="permission"
              legend="What may they do?"
              options={PERMISSION_OPTIONS}
              value={permission}
              onChange={setPermission}
            />
            <Button
              busy={busy === 'create'}
              onClick={() =>
                void run('create', async () => {
                  setCopied(false);
                  setCreated(
                    await api<TrustInviteCreated>('/trusted-circle/invites', {
                      method: 'POST',
                      body: { permission },
                    }),
                  );
                })
              }
            >
              Create a private link
            </Button>
          </div>
        )}
      </Card>

      {view.pendingInvites.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">Unused links</h2>
          <ul className="mt-3 divide-y divide-line">
            {view.pendingInvites.map((i) => (
              <li
                key={i.id}
                className="flex items-center justify-between gap-4 py-3 text-subheadline"
              >
                <span className="text-ink">
                  {TRUST_PERMISSIONS[i.permission].label} · expires {formatDate(i.expiresAt)}
                </span>
                <Button
                  variant="quiet"
                  busy={busy === i.id}
                  onClick={() =>
                    void run(i.id, () =>
                      api(`/trusted-circle/invites/${i.id}`, { method: 'DELETE' }),
                    )
                  }
                >
                  Cancel link
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <UsageNote>You approve every recommendation and introduction yourself.</UsageNote>
    </div>
  );
}
