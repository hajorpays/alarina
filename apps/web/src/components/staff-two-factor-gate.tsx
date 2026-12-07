'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { Button, Card, TextField } from './ui';
import { FormError } from './form';

interface Status {
  required: boolean;
  enrolled: boolean;
  verified: boolean;
}
interface Setup {
  secret: string;
  uri: string;
}

/**
 * Staff pages open only once this session has passed a code from an authenticator app
 * (security-controls gap "a second factor for staff"). The API enforces it; this asks for it.
 * Anyone the check doesn't apply to (signed out, not staff) sees the page, which handles them.
 */
export function StaffTwoFactorGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status | 'skip'>();
  const [setup, setSetup] = useState<Setup>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let alive = true;
    api<Status>('/auth/staff-2fa')
      .then((s) => alive && setStatus(s))
      .catch((e: unknown) => {
        if (!alive) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setStatus('skip');
        else setError(e instanceof Error ? e.message : 'Something went wrong.');
      });
    return () => {
      alive = false;
    };
  }, []);

  if (status === 'skip' || (status && (!status.required || status.verified))) return <>{children}</>;

  async function startSetup() {
    setBusy(true);
    setError(undefined);
    try {
      setSetup(await api<Setup>('/auth/staff-2fa/setup', { method: 'POST' }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (code.length !== 6) return;
    setBusy(true);
    setError(undefined);
    try {
      await api('/auth/staff-2fa/verify', { method: 'POST', body: { code } });
      setStatus({ required: true, enrolled: true, verified: true });
    } catch (err) {
      setCode('');
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const needsSetup = status && !status.enrolled && !setup;
  const codeForm = (label: string) => (
    <form onSubmit={(e) => void verify(e)} className="flex flex-col gap-4">
      <TextField
        id="staff-2fa-code"
        label="Code from your authenticator app"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        placeholder="123456"
      />
      <Button type="submit" busy={busy} disabled={code.length !== 6}>
        {label}
      </Button>
    </form>
  );

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 py-10">
      <Card className="flex flex-col gap-4">
        <h1 className="text-title2 font-bold text-ink">
          {needsSetup || setup ? 'Set up your authenticator app' : 'Enter your code'}
        </h1>
        {!status ? (
          error ? null : <p className="text-subheadline text-ink-soft">Checking…</p>
        ) : needsSetup ? (
          <>
            <p className="text-subheadline text-ink-soft">
              Staff tools need a code from an authenticator app (Google Authenticator, Microsoft
              Authenticator, 1Password) each time you sign in.
            </p>
            <Button type="button" busy={busy} onClick={() => void startSetup()}>
              Set up
            </Button>
          </>
        ) : setup ? (
          <>
            <p className="text-subheadline text-ink-soft">
              In your authenticator app, choose “Enter a setup key” and type this key. On a phone
              with the app, you can <a href={setup.uri} className="font-medium underline underline-offset-4">open it directly</a>.
            </p>
            <p className="select-all rounded-xl bg-black/5 p-3 text-center font-mono text-body font-semibold tracking-wider text-ink">
              {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
            </p>
            {codeForm('Confirm')}
          </>
        ) : (
          codeForm('Continue')
        )}
        <FormError message={error} />
        <p className="text-footnote text-ink-soft">Lost your phone? Ask a super admin to reset it.</p>
      </Card>
    </div>
  );
}
