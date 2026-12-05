'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  REFERRER_STATUS_LABELS,
  type ReferralCreated,
  type ReferralReceived,
  type ReferralSent,
  type SuggestablePerson,
  type TrustedByEntry,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { Checkbox, FormError, NoteField, SelectField } from '@/components/form';
import { SharePanel } from '@/components/share-panel';
import { FormSkeleton } from '@/components/skeleton';

/** Cross-network referrals (CLAUDE.md §6.10 B, H): send, explore and act on referrals. */
export function ReferView() {
  const router = useRouter();
  const [trustedBy, setTrustedBy] = useState<TrustedByEntry[]>();
  const [sent, setSent] = useState<ReferralSent[]>([]);
  const [received, setReceived] = useState<ReferralReceived[]>([]);
  const [people, setPeople] = useState<SuggestablePerson[]>([]);
  const [friend, setFriend] = useState('');
  const [note, setNote] = useState('');
  const [share, setShare] = useState<{ created: ReferralCreated; title: string }>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();

  const load = useCallback(async () => {
    try {
      const [t, r, p] = await Promise.all([
        api<TrustedByEntry[]>('/trusted-by'),
        api<{ sent: ReferralSent[]; received: ReferralReceived[] }>('/network-referrals'),
        api<SuggestablePerson[]>('/introduction-proposals/people'),
      ]);
      setTrustedBy(t);
      setSent(r.sent.filter((s) => s.kind === 'MATCHMAKER_REFERRAL'));
      setReceived(r.received);
      setPeople(p);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/refer');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run<T>(key: string, fn: () => Promise<T>, after?: (v: T) => void) {
    setBusy(key);
    setError(undefined);
    try {
      const v = await fn();
      after?.(v);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  if (!trustedBy) {
    return error ? <FormError message={error} /> : <FormSkeleton />;
  }

  const referable = trustedBy.filter((t) => t.permission === 'TRUSTED_MATCHMAKER');
  const open = received.filter((r) => r.status === 'EXPLORING');
  const past = received.filter((r) => r.status !== 'EXPLORING');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">Referrals</h1>
        <p className="mt-2 leading-relaxed text-ink-soft">
          They see only an anonymous preview, never your friend&apos;s details.
        </p>
      </div>
      <FormError message={error} />

      {share?.created.link && (
        <div className="flex flex-col gap-2">
          <SharePanel
            share={{ link: share.created.link, message: share.created.message ?? '', whatsappUrl: share.created.whatsappUrl ?? '' }}
            nomineeName={null}
            title={`Now send it to ${share.title} personally`}
            hint="We don't keep a copy of this link, so share it now. If you lose it, cancel this referral and create a new one."
          />
          <p className="text-subheadline text-ink-soft">
            The link works once and expires on {formatDate(share.created.referral.expiresAt, false)}
            .
          </p>
        </div>
      )}

      {open.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">Asked of you</h2>
          <ul className="mt-3 flex flex-col gap-6">
            {open.map((r) => (
              <ReceivedItem
                key={r.id}
                r={r}
                people={people}
                busy={busy}
                onSuggest={(body) =>
                  run(`s-${r.id}`, () =>
                    api(`/network-referrals/${r.id}/suggest`, { method: 'POST', body }),
                  )
                }
                onForward={(body) =>
                  run(
                    `f-${r.id}`,
                    () =>
                      api<ReferralCreated>(`/network-referrals/${r.id}/forward`, {
                        method: 'POST',
                        body,
                      }),
                    (created) => setShare({ created, title: 'the matchmaker you have in mind' }),
                  )
                }
                onDecline={() =>
                  run(`d-${r.id}`, () =>
                    api(`/network-referrals/${r.id}/decline`, { method: 'POST' }),
                  )
                }
              />
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="text-lg font-semibold text-ink">Refer a friend to another matchmaker</h2>
        {referable.length === 0 ? (
          <p className="mt-2 text-subheadline leading-relaxed text-ink-soft">
            You can refer friends who have made you a <em>trusted matchmaker</em> in their circle.
          </p>
        ) : (
          <div className="mt-4 flex flex-col gap-4">
            <SelectField id="friend" label="Friend" value={friend} onChange={setFriend}>
              <option value="">Choose…</option>
              {referable.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </SelectField>
            <NoteField
              id="ref-note"
              label="A note for the matchmaker"
              value={note}
              onChange={setNote}
              hint="Only the matchmaker you send it to sees this. Please don't include your friend's name or contact details."
            />
            <Button
              className="self-start"
              disabled={!friend}
              busy={busy === 'create'}
              onClick={() =>
                void run(
                  'create',
                  () =>
                    api<ReferralCreated>('/network-referrals', {
                      method: 'POST',
                      body: { trustId: friend, note: note.trim() || undefined },
                    }),
                  (created) => {
                    setShare({ created, title: 'the matchmaker you have in mind' });
                    setFriend('');
                    setNote('');
                  },
                )
              }
            >
              Create a private link
            </Button>
          </div>
        )}
        {sent.length > 0 && (
          <ul className="mt-5 divide-y divide-line">
            {sent.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="font-medium text-ink">{s.subjectName}</p>
                  <p className="text-subheadline text-ink-soft">
                    {s.recipientName ? `With ${s.recipientName} · ` : ''}
                    {formatDate(s.createdAt, false)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="rounded-full bg-sand px-3 py-1 text-caption text-ink-soft">
                    {REFERRER_STATUS_LABELS[s.status]}
                  </span>
                  {(s.status === 'SENT' || s.status === 'OPENED') && (
                    <Button
                      variant="quiet"
                      className="min-h-0 text-subheadline"
                      busy={busy === `r-${s.id}`}
                      onClick={() =>
                        void run(`r-${s.id}`, () =>
                          api(`/network-referrals/${s.id}/revoke`, { method: 'POST' }),
                        )
                      }
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {past.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold text-ink">Earlier referrals to you</h2>
          <ul className="mt-3 divide-y divide-line text-subheadline">
            {past.map((r) => (
              <li key={r.id} className="flex justify-between gap-4 py-2">
                <span className="text-ink">From {r.fromName}</span>
                <span className="text-ink-soft">
                  {r.status === 'SUGGESTED' ? 'You suggested someone' : 'Closed'}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function ReceivedItem({
  r,
  people,
  busy,
  onSuggest,
  onForward,
  onDecline,
}: {
  r: ReferralReceived;
  people: SuggestablePerson[];
  busy: string | undefined;
  onSuggest: (body: { ref: string; note?: string; showMyName: boolean }) => void;
  onForward: (body: { note?: string }) => void;
  onDecline: () => void;
}) {
  const [ref, setRef] = useState('');
  const [note, setNote] = useState('');
  const [showName, setShowName] = useState(true);
  const request = r.kind === 'PARTICIPANT_REQUEST';
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <div>
        <p className="font-medium text-ink">
          {request ? `${r.fromName} asked for your help` : `Referred by ${r.fromName}`}
        </p>
        <p className="text-subheadline text-ink-soft">
          Open until {formatDate(r.expiresAt, false)}
        </p>
        {r.note && <p className="mt-2 rounded-xl bg-sand p-3 text-ink">&ldquo;{r.note}&rdquo;</p>}
      </div>
      {!request && (
        <dl className="grid gap-1 text-subheadline sm:grid-cols-[9rem_1fr]">
          {r.about.map((i, n) => (
            <div key={`${i.label}-${n}`} className="contents">
              <dt className="text-ink-soft">{i.label}</dt>
              <dd className="text-ink">{i.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <SelectField
        id={`ref-${r.id}`}
        label="Suggest someone from your circle"
        value={ref}
        onChange={setRef}
      >
        <option value="">Choose…</option>
        {people.map((p) => (
          <option key={p.ref} value={p.ref}>
            {p.name}
          </option>
        ))}
      </SelectField>
      <NoteField
        id={`note-${r.id}`}
        label="Why they might get on"
        value={note}
        onChange={setNote}
        hint="Both people will see this note."
      />
      <Checkbox id={`show-${r.id}`} checked={showName} onChange={setShowName}>
        Let each person see the name of the friend who suggested them
      </Checkbox>
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={!ref}
          busy={busy === `s-${r.id}`}
          onClick={() => onSuggest({ ref, note: note.trim() || undefined, showMyName: showName })}
        >
          Suggest
        </Button>
        {!request && (
          <Button
            variant="secondary"
            busy={busy === `f-${r.id}`}
            onClick={() => onForward({ note: note.trim() || undefined })}
          >
            Pass on to another matchmaker
          </Button>
        )}
        <Button variant="quiet" busy={busy === `d-${r.id}`} onClick={onDecline}>
          No one comes to mind
        </Button>
      </div>
    </li>
  );
}
