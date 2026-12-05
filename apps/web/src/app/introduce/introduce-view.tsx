'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  PROPOSAL_TYPE_LABELS,
  SUGGESTION_STATUS_LABELS,
  type SuggestablePerson,
  type SuggestionSummary,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card } from '@/components/ui';
import { Checkbox, FormError, NoteField, SelectField, UsageNote } from '@/components/form';
import { FormSkeleton } from '@/components/skeleton';

/** "Suggest two friends for an introduction" (CLAUDE.md §6.10 A, H). */
export function IntroduceView() {
  const router = useRouter();
  const [people, setPeople] = useState<SuggestablePerson[]>();
  const [mine, setMine] = useState<SuggestionSummary[]>([]);
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [note, setNote] = useState('');
  const [showName, setShowName] = useState(true);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [sent, setSent] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, m] = await Promise.all([
        api<SuggestablePerson[]>('/introduction-proposals/people'),
        api<SuggestionSummary[]>('/introduction-proposals'),
      ]);
      setPeople(p);
      setMine(m);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/introduce');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    setBusy('create');
    setError(undefined);
    setSent(false);
    try {
      await api('/introduction-proposals', {
        method: 'POST',
        body: { people: [first, second], note: note.trim() || undefined, showMyName: showName },
      });
      setFirst('');
      setSecond('');
      setNote('');
      setSent(true);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  async function withdraw(id: string) {
    setBusy(id);
    setError(undefined);
    try {
      await api(`/introduction-proposals/${id}/withdraw`, { method: 'POST' });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
    }
  }

  if (!people) {
    return error ? <FormError message={error} /> : <FormSkeleton />;
  }

  const label = (p: SuggestablePerson) =>
    `${p.name}${p.via === 'NOMINATION' ? ' (you invited them)' : ''}`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Suggest two friends
        </h1>
        <p className="mt-2 leading-relaxed text-ink-soft">
          Each friend sees an anonymous preview and decides privately.
        </p>
      </div>
      <FormError message={error} />

      <Card>
        {people.length < 2 ? (
          <p className="text-subheadline leading-relaxed text-ink-soft">
            You can suggest friends who have made you a matchmaker in their trusted circle, and
            friends you have invited. Once there are at least two, you can suggest them here.{' '}
            <Link
              href="/nominate"
              className="font-medium text-clay underline-offset-4 hover:underline"
            >
              Invite a friend
            </Link>
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            <SelectField id="first" label="First friend" value={first} onChange={setFirst}>
              <option value="">Choose…</option>
              {people.map((p) => (
                <option key={p.ref} value={p.ref} disabled={p.ref === second}>
                  {label(p)}
                </option>
              ))}
            </SelectField>
            <SelectField id="second" label="Second friend" value={second} onChange={setSecond}>
              <option value="">Choose…</option>
              {people.map((p) => (
                <option key={p.ref} value={p.ref} disabled={p.ref === first}>
                  {label(p)}
                </option>
              ))}
            </SelectField>
            <NoteField
              id="note"
              label="Why you think they'd get on"
              value={note}
              onChange={setNote}
              hint="Both of them will see this note."
            />
            <Checkbox id="show-name" checked={showName} onChange={setShowName}>
              Let them see that the suggestion came from me
            </Checkbox>
            <Button
              className="self-start"
              disabled={!first || !second || first === second}
              busy={busy === 'create'}
              onClick={() => void submit()}
            >
              Suggest the introduction
            </Button>
            {sent && (
              <p className="text-subheadline text-sage" role="status">
                Done. If they are both ready, each will be asked privately; otherwise it waits until
                they are.
              </p>
            )}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="text-lg font-semibold text-ink">Your suggestions and referrals</h2>
        {mine.length === 0 ? (
          <p className="mt-2 text-subheadline text-ink-soft">None yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {mine.map((s) => (
              <li key={s.id} className="flex flex-col gap-1 py-3">
                <div className="flex items-center justify-between gap-4">
                  <p className="font-medium text-ink">{s.people.join(' & ')}</p>
                  <span className="shrink-0 rounded-full bg-sand px-3 py-1 text-caption text-ink-soft">
                    {SUGGESTION_STATUS_LABELS[s.status]}
                  </span>
                </div>
                <p className="text-subheadline text-ink-soft">
                  {PROPOSAL_TYPE_LABELS[s.type]} · {formatDate(s.createdAt, false)}
                </p>
                {s.role === 'INITIATOR' && s.status === 'IN_PROGRESS' && (
                  <Button
                    variant="quiet"
                    className="min-h-0 self-start text-subheadline"
                    busy={busy === s.id}
                    onClick={() => void withdraw(s.id)}
                  >
                    Withdraw suggestion
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <UsageNote>
        You&apos;ll only see &ldquo;in progress&rdquo; or &ldquo;closed&rdquo;, never who said yes
        or no.
      </UsageNote>
    </div>
  );
}
