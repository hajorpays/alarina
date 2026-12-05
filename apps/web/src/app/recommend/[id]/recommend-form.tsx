'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ACQUAINTANCE_DURATIONS,
  ANONYMOUS_SENDER,
  MAX_RECOMMENDATION_NOTE,
  NOMINEE_RELATIONSHIPS,
  type AcquaintanceDuration,
  type NomineeRelationship,
  type TrustedByEntry,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui';
import { Checkbox, FormError, SelectField, UsageNote } from '@/components/form';
import { FormSkeleton } from '@/components/skeleton';

/** A trusted-circle member writes a recommendation. The person approves it before it is used. */
export function RecommendForm({ trustId }: { trustId: string }) {
  const router = useRouter();
  const [entry, setEntry] = useState<TrustedByEntry | null>();
  const [relationship, setRelationship] = useState<NomineeRelationship | ''>('');
  const [acquaintance, setAcquaintance] = useState<AcquaintanceDuration | ''>('');
  const [note, setNote] = useState('');
  const [hideMyName, setHideMyName] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    api<TrustedByEntry[]>('/trusted-by')
      .then((list) => setEntry(list.find((e) => e.id === trustId) ?? null))
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401)
          router.replace(`/sign-in?next=${encodeURIComponent(`/recommend/${trustId}`)}`);
        else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
      });
  }, [trustId, router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!relationship) {
      setError('Choose how you know them.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await api('/recommendations', {
        method: 'POST',
        body: {
          trustId,
          relationship,
          ...(acquaintance ? { acquaintance } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(hideMyName ? { hideMyName: true } : {}),
        },
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (entry === undefined) {
    return error ? <FormError message={error} /> : <FormSkeleton fields={3} />;
  }
  if (entry === null) {
    return (
      <div className="py-8">
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          This isn&apos;t available
        </h1>
        <p className="mt-3 text-ink-soft">
          You can only recommend friends who have added you to their trusted circle.
        </p>
      </div>
    );
  }
  if (done) {
    return (
      <div className="flex flex-col gap-4 py-8">
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">Thank you</h1>
        <p className="text-ink-soft">
          {entry.name} will see your recommendation and decide whether to use it. You won&apos;t be
          told either way, and you can withdraw it at any time from your home page.
        </p>
        <Link
          href="/home"
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-6 text-subheadline font-semibold text-snow shadow-[0_6px_16px_-6px_rgb(20_33_61/0.6)] transition-transform hover:bg-indigo-soft active:scale-[0.97]"
        >
          Go to home
        </Link>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-6">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Recommend {entry.name}
        </h1>
        <p className="mt-2 leading-relaxed text-ink-soft">
          A few honest words from a friend help others feel at ease. People {entry.name} is
          introduced to never see your name: only your relationship and, if {entry.name} chooses,
          your note.
        </p>
      </div>
      <FormError message={error} />
      <SelectField
        id="relationship"
        label="How do you know them?"
        value={relationship}
        onChange={(v) => setRelationship(v as NomineeRelationship)}
      >
        <option value="">Choose…</option>
        {Object.entries(NOMINEE_RELATIONSHIPS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      <SelectField
        id="acquaintance"
        label="How long have you known them? (optional)"
        value={acquaintance}
        onChange={(v) => setAcquaintance(v as AcquaintanceDuration | '')}
      >
        <option value="">Prefer not to say</option>
        {Object.entries(ACQUAINTANCE_DURATIONS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="note" className="text-subheadline font-medium text-ink">
          What should people know about them? (optional)
        </label>
        <textarea
          id="note"
          rows={4}
          maxLength={MAX_RECOMMENDATION_NOTE}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-describedby="note-hint"
          className="rounded-2xl border border-line bg-white px-4 py-3 text-body text-ink placeholder:text-ink-soft/60 focus:border-clay focus:outline-none"
        />
        <p id="note-hint" className="text-subheadline text-ink-soft">
          {MAX_RECOMMENDATION_NOTE - note.length} characters left.
        </p>
      </div>
      <div className="flex flex-col gap-2 rounded-2xl bg-sand p-4">
        <Checkbox id="hideMyName" checked={hideMyName} onChange={setHideMyName}>
          Don&apos;t show my name to {entry.name}
        </Checkbox>
        <p className="pl-8 text-subheadline text-ink-soft">
          {hideMyName
            ? `They will see it as from "${ANONYMOUS_SENDER[relationship || 'FRIEND'].toLowerCase()}" in their trusted circle. If you are the only one there, they may still guess. Alárinà keeps a private record that it was you, to prevent misuse.`
            : `${entry.name} sees your name, so they can decide knowingly whether to add it to their profile.`}
        </p>
      </div>
      <UsageNote>Only what you know first-hand, and nothing private.</UsageNote>
      <Button type="submit" busy={busy}>
        Send recommendation
      </Button>
    </form>
  );
}
