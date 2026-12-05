'use client';

import { useState, type FormEvent } from 'react';
import type { MeResponse } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button, Card, TextField } from '@/components/ui';

/** Matchmaker onboarding: the name friends will see on invitations. */
export function NameCard({ onSaved }: { onSaved: (me: MeResponse) => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      onSaved(
        await api<MeResponse>('/auth/me', { method: 'PATCH', body: { preferredName: name } }),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        <div>
          <h2 className="text-lg font-semibold text-ink">What do your friends call you?</h2>
          <p className="mt-1 text-subheadline text-ink-soft">Shown on invitations you send.</p>
        </div>
        <TextField
          id="preferredName"
          label="Your first or preferred name"
          autoComplete="given-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          error={error}
        />
        <Button
          type="submit"
          busy={busy}
          disabled={name.trim().length === 0}
          className="sm:self-start"
        >
          Save name
        </Button>
      </form>
    </Card>
  );
}
