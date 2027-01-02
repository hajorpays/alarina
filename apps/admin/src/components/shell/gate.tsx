'use client';

import { motion } from 'motion/react';
import { ArrowLeft, Mail, ShieldCheck, Smartphone } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { emailProblem, type OtpRequestResponse } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Button, Field, Input } from '@/components/ui/controls';
import { ErrorNote } from '@/components/ui/data';
import { AuthCard, AuthShell, CodeInput, Steps } from './auth';
import { Mark } from './mark';

/** Shows the dashboard only to signed-in staff who have passed the authenticator check. */
export function Gate({ children }: { children: ReactNode }) {
  const { session } = useSession();
  if (session.state === 'loading') {
    return (
      <Centre>
        <motion.div animate={{ scale: [1, 1.06, 1] }} transition={{ repeat: Infinity, duration: 1.6 }}>
          <Mark size={52} />
        </motion.div>
      </Centre>
    );
  }
  if (session.state === 'signed-out') return <SignIn />;
  if (session.state === 'not-staff') return <NotStaff />;
  if (session.state === 'needs-2fa') return <TwoFactor enrolled={session.twoFactor.enrolled} />;
  return <>{children}</>;
}

function Centre({ children }: { children: ReactNode }) {
  return <main className="grid min-h-dvh place-items-center p-4">{children}</main>;
}

function describeDevice(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `Admin · ${browser}`;
}

const RESEND_AFTER_S = 30;

/** The legal pages, served by the member app (docs/railway.md). Unset: the text has no links. */
const LEGAL = process.env.NEXT_PUBLIC_MEMBER_APP_URL ? `${process.env.NEXT_PUBLIC_MEMBER_APP_URL.replace(/\/$/, '')}/legal` : null;

function SignIn() {
  const { refresh } = useSession();
  const [step, setStep] = useState<'email' | 'code' | 'consent'>('email');
  const [agree, setAgree] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function send() {
    const problem = emailProblem(email);
    if (problem) return setError(new Error(problem));
    setBusy(true);
    setError(undefined);
    try {
      await api<OtpRequestResponse>('/auth/otp/request', { method: 'POST', body: { email: email.trim() } });
      setStep('code');
      setCode('');
      setWait(RESEND_AFTER_S);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function verify(value = code, consent = false) {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api('/auth/otp/verify', {
        method: 'POST',
        body: { email: email.trim(), code: value, deviceLabel: describeDevice(), ...(consent ? { acceptTerms: true, confirmAdult: true } : {}) },
      });
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CONSENT_REQUIRED') {
        // A new address would be a new member account: staff accounts are made by a super admin.
        if (err.body.isNewAccount !== false) {
          setCode('');
          setError(new Error('There is no staff account for this address. Ask a super admin for access.'));
        } else {
          // A staff account made for this person that hasn't agreed yet: they agree themselves,
          // once, and the same code is used again (it isn't spent until sign-in completes).
          setStep('consent');
        }
      } else {
        setCode('');
        setError(err);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <AuthCard
        stepKey={step}
        steps={<Steps at={step === 'email' ? 0 : 1} />}
        title={step === 'email' ? 'Welcome back' : step === 'code' ? 'Check your inbox' : 'One quick thing'}
        sub={
          step === 'email' ? (
            'Sign in with your staff email. We’ll send you a 6-digit code.'
          ) : step === 'consent' ? (
            'Your first sign-in. Please confirm this before we open the dashboard.'
          ) : (
            <>
              We sent a code to <span className="font-semibold text-fg">{email.trim()}</span>.
            </>
          )
        }
      >
        {step === 'consent' ? (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (agree) void verify(code, true);
            }}
            className="flex flex-col gap-4"
          >
            <label className="flex cursor-pointer items-start gap-3 rounded-ctl border border-edge p-4 text-[14px] leading-snug">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]" />
              <span>
                I’m 18 or older and I agree to MyAlárinà’s{' '}
                {LEGAL ? (
                  <>
                    <a href={`${LEGAL}/terms`} target="_blank" rel="noreferrer" className="font-semibold text-accent underline">Terms</a> and{' '}
                    <a href={`${LEGAL}/privacy`} target="_blank" rel="noreferrer" className="font-semibold text-accent underline">Privacy Notice</a>
                  </>
                ) : (
                  'Terms and Privacy Notice'
                )}
                .
              </span>
            </label>
            {error ? <ErrorNote error={error} /> : null}
            <Button type="submit" variant="primary" busy={busy} disabled={!agree} className="!h-12">
              Continue
            </Button>
          </form>
        ) : step === 'email' ? (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void send();
            }}
            className="flex flex-col gap-4"
          >
            <Field label="Work email" htmlFor="email">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-fg-faint" />
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="!h-12 !pl-11"
                />
              </div>
            </Field>
            {error ? <ErrorNote error={error} /> : null}
            <Button type="submit" variant="primary" busy={busy} disabled={!email.includes('@')} className="!h-12">
              Email me a code
            </Button>
          </form>
        ) : (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void verify();
            }}
            className="flex flex-col gap-4"
          >
            <CodeInput value={code} onChange={setCode} onComplete={(v) => void verify(v)} disabled={busy} label="Emailed code" />
            {error ? <ErrorNote error={error} /> : null}
            <Button type="submit" variant="primary" busy={busy} disabled={code.length !== 6} className="!h-12">
              Continue
            </Button>
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setError(undefined);
                }}
                className="inline-flex items-center gap-1.5 font-semibold text-fg-soft transition hover:text-fg"
              >
                <ArrowLeft className="size-4" /> Different email
              </button>
              <button
                type="button"
                disabled={wait > 0 || busy}
                onClick={() => void send()}
                className="font-semibold text-accent transition enabled:hover:underline disabled:text-fg-faint"
              >
                {wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
              </button>
            </div>
          </form>
        )}
      </AuthCard>
    </AuthShell>
  );
}

function TwoFactor({ enrolled }: { enrolled: boolean }) {
  const { refresh, signOut } = useSession();
  const [setup, setSetup] = useState<{ secret: string; uri: string }>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      setSetup(await api<{ secret: string; uri: string }>('/auth/staff-2fa/setup', { method: 'POST' }));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function verify(value = code) {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api('/auth/staff-2fa/verify', { method: 'POST', body: { code: value } });
      await refresh();
    } catch (err) {
      setCode('');
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const needsSetup = !enrolled && !setup;
  return (
    <AuthShell>
      <AuthCard
        stepKey={needsSetup ? 'intro' : setup ? 'setup' : 'code'}
        steps={<Steps at={2} />}
        title={needsSetup ? 'One more lock' : setup ? 'Add MyAlárinà to your app' : 'Authenticator code'}
        sub={
          needsSetup
            ? 'Staff tools need a code from an authenticator app once each session.'
            : setup
              ? 'Add this key in your authenticator app, then enter the 6-digit code it shows.'
              : 'Open your authenticator app and enter the 6-digit code for MyAlárinà.'
        }
      >
        {needsSetup ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3 rounded-card bg-accent-soft p-4 text-[13.5px] leading-relaxed">
              <Smartphone className="mt-0.5 size-5 shrink-0 text-accent" />
              <span>Google Authenticator, Microsoft Authenticator, Authy or 1Password all work. It takes about a minute.</span>
            </div>
            {error ? <ErrorNote error={error} /> : null}
            <Button variant="primary" busy={busy} onClick={() => void start()} className="!h-12" icon={<ShieldCheck className="size-4" />}>
              Set up my authenticator
            </Button>
          </div>
        ) : (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void verify();
            }}
            className="flex flex-col gap-4"
          >
            {setup && (
              <div className="rounded-card bg-[var(--glass)] p-4 text-[13px] text-fg-soft">
                <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-wider text-fg-faint">Setup key</div>
                <p className="select-all break-all font-mono text-[15px] font-semibold tracking-wider text-fg">
                  {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
                </p>
                <p className="mt-3">
                  In your app choose “Enter a setup key”, or{' '}
                  <a href={setup.uri} className="font-semibold text-accent underline underline-offset-4">
                    open it on this device
                  </a>
                  .
                </p>
              </div>
            )}
            <CodeInput value={code} onChange={setCode} onComplete={(v) => void verify(v)} disabled={busy} label="Authenticator code" />
            {error ? <ErrorNote error={error} /> : null}
            <Button type="submit" variant="primary" busy={busy} disabled={code.length !== 6} className="!h-12">
              {setup ? 'Confirm and continue' : 'Continue'}
            </Button>
            <p className="text-center text-[12.5px] text-fg-faint">Lost your phone? Ask a super admin to reset it.</p>
          </form>
        )}
        <Button variant="ghost" className="mt-2 w-full" onClick={() => void signOut()}>
          Sign out
        </Button>
      </AuthCard>
    </AuthShell>
  );
}

function NotStaff() {
  const { signOut } = useSession();
  return (
    <AuthShell>
      <AuthCard stepKey="not-staff" title="This one’s for the team" sub="This account doesn’t have access to the admin dashboard. Members use the MyAlárinà app.">
        <Button variant="primary" className="!h-12 w-full" onClick={() => void signOut()}>
          Sign out
        </Button>
      </AuthCard>
    </AuthShell>
  );
}
