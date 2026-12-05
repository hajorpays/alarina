'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import {
  APPEAL_STATUS_LABELS,
  MAX_APPEAL_DETAILS,
  MIN_APPEAL_DETAILS,
  normalizeEmail,
  normalizeNigerianPhone,
  passwordProblem,
  type AppealStatus,
  type OtpRequestResponse,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button, TextField } from '@/components/ui';
import { GoogleButton } from '@/components/google-button';
import { describeDevice } from '@/lib/format';
import { useContactChannels } from '@/lib/channels';

type Step = 'start' | 'code' | 'consent' | 'unavailable';
/**
 * signin: email + password. create/reset: an email code proves the address, then a password
 * is set (ADR 0029). code: plain email-code sign-in, or a phone number while SMS is on.
 */
export type Purpose = 'signin' | 'create' | 'reset' | 'code';

const GOOGLE_ERRORS: Record<string, string> = {
  failed: "Google sign-in didn't finish. Please try again.",
  unavailable: "This account can't sign in right now. Please contact support.",
  conflict: 'That email is already linked to a different Google account.',
};

export function SignInFlow({
  showDevHint,
  next = '/home',
  googleError,
  initialPurpose = 'signin',
}: {
  showDevHint: boolean;
  next?: string;
  googleError?: string;
  initialPurpose?: Purpose;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('start');
  const [purpose, setPurpose] = useState<Purpose>(initialPurpose);
  const [method, setMethod] = useState<'EMAIL' | 'PHONE'>('EMAIL');
  const { sms, google } = useContactChannels();
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [isNewAccount, setIsNewAccount] = useState(true);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [confirmAdult, setConfirmAdult] = useState(false);
  const [error, setError] = useState<string | undefined>(
    googleError ? GOOGLE_ERRORS[googleError] : undefined,
  );
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  // Suspended accounts only (ADR 0020): set after the person proved they hold the account.
  const [appealToken, setAppealToken] = useState<string>();
  const [appealStatus, setAppealStatus] = useState<AppealStatus>();
  const [appealText, setAppealText] = useState('');

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const setsPassword = purpose === 'create' || purpose === 'reset';
  const contact = method === 'EMAIL' ? { email } : { phone };
  const sentTo = method === 'EMAIL' ? email.trim() : phone;

  function choose(p: Purpose) {
    setError(undefined);
    setPurpose(p);
    setMethod('EMAIL');
    setPassword('');
    setStep('start');
  }

  /** Errors every sign-in path shares: consent needed, or a suspended account. */
  function handle(e: unknown) {
    if (e instanceof ApiError && e.code === 'CONSENT_REQUIRED') {
      setIsNewAccount(e.body.isNewAccount === true);
      setStep('consent');
    } else if (e instanceof ApiError && e.code === 'ACCOUNT_UNAVAILABLE') {
      const token = typeof e.body.appealToken === 'string' ? e.body.appealToken : undefined;
      const status = e.body.appealStatus as AppealStatus | undefined;
      setAppealToken(token);
      setAppealStatus(status && status in APPEAL_STATUS_LABELS ? status : undefined);
      setStep('unavailable');
    } else {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }

  async function signInWithPassword(withConsent: boolean) {
    setError(undefined);
    if (!normalizeEmail(email)) return setError('Enter a valid email address.');
    if (!password) return setError('Enter your password.');
    setBusy(true);
    try {
      await api('/auth/password/sign-in', {
        method: 'POST',
        body: {
          email,
          password,
          ...(withConsent ? { acceptTerms, confirmAdult } : {}),
          deviceLabel: describeDevice(),
        },
      });
      router.replace(next);
    } catch (e) {
      handle(e);
    } finally {
      setBusy(false);
    }
  }

  async function requestCode() {
    setError(undefined);
    if (method === 'EMAIL' && !normalizeEmail(email)) {
      return setError('Enter a valid email address.');
    }
    if (method === 'PHONE' && !normalizeNigerianPhone(phone)) {
      return setError('Enter a valid Nigerian mobile number, e.g. 0803 123 4567.');
    }
    setBusy(true);
    try {
      const res = await api<OtpRequestResponse>('/auth/otp/request', {
        method: 'POST',
        body: contact,
      });
      setResendIn(res.resendAfterSeconds);
      setCode('');
      setStep('code');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function verify(withConsent: boolean) {
    setError(undefined);
    if (setsPassword) {
      const problem = passwordProblem(password, email);
      if (problem) return setError(problem);
    }
    setBusy(true);
    try {
      await api('/auth/otp/verify', {
        method: 'POST',
        body: {
          ...contact,
          code,
          ...(setsPassword ? { newPassword: password } : {}),
          ...(withConsent ? { acceptTerms, confirmAdult } : {}),
          deviceLabel: describeDevice(),
        },
      });
      router.replace(next);
    } catch (e) {
      handle(e);
    } finally {
      setBusy(false);
    }
  }

  async function appeal() {
    setError(undefined);
    setBusy(true);
    try {
      await api('/appeals', { method: 'POST', body: { token: appealToken, details: appealText } });
      setAppealToken(undefined);
      setAppealStatus('RECEIVED');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'start') void (purpose === 'signin' ? signInWithPassword(false) : requestCode());
    else if (step === 'code') void verify(false);
    else if (step === 'unavailable') void appeal();
    else void (purpose === 'signin' ? signInWithPassword(true) : verify(true));
  };

  const titles: Record<Purpose, string> = {
    signin: 'Welcome back',
    create: 'Create your account',
    reset: 'Reset your password',
    code: 'Sign in with a code',
  };

  const passwordField = (id: string, label: string, autoComplete: string) => (
    <div className="relative">
      <TextField
        id={id}
        label={label}
        type={showPassword ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        hint={setsPassword ? 'At least 10 characters.' : undefined}
      />
      <button
        type="button"
        onClick={() => setShowPassword((v) => !v)}
        aria-pressed={showPassword}
        className="absolute right-3 top-[2.35rem] rounded-full px-3 py-1.5 text-footnote font-semibold text-ink-soft hover:text-ink"
      >
        {showPassword ? 'Hide' : 'Show'}
      </button>
    </div>
  );

  const errorLine = error && (
    <p role="alert" className="text-subheadline text-danger">
      {error}
    </p>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {step === 'start' && (
        <>
          <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
            {titles[purpose]}
          </h1>

          {google && (purpose === 'signin' || purpose === 'create') && (
            <>
              <GoogleButton next={next} />
              <div
                className="flex items-center gap-3 text-footnote text-ink-soft"
                aria-hidden="true"
              >
                <span className="h-px flex-1 bg-line" />
                or
                <span className="h-px flex-1 bg-line" />
              </div>
            </>
          )}

          {method === 'EMAIL' ? (
            <TextField
              key="email"
              id="email"
              label="Email"
              type="email"
              inputMode="email"
              autoComplete={purpose === 'create' ? 'email' : 'username'}
              autoCapitalize="none"
              spellCheck={false}
              placeholder="tolu@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoFocus={!google}
            />
          ) : (
            <TextField
              key="phone"
              id="phone"
              label="Mobile number"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0803 123 4567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              autoFocus
            />
          )}

          {purpose === 'signin' && passwordField('password', 'Password', 'current-password')}
          {errorLine}

          <Button type="submit" busy={busy}>
            {purpose === 'signin' ? 'Sign in' : 'Email me a code'}
          </Button>

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-subheadline">
            {purpose === 'signin' ? (
              <>
                <TextButton onClick={() => choose('reset')}>Forgot password?</TextButton>
                <TextButton onClick={() => choose('code')}>Use an email code</TextButton>
              </>
            ) : (
              <TextButton onClick={() => choose('signin')}>Sign in with a password</TextButton>
            )}
            {purpose === 'code' && sms && (
              <TextButton onClick={() => setMethod(method === 'EMAIL' ? 'PHONE' : 'EMAIL')}>
                {method === 'EMAIL' ? 'Use a phone number' : 'Use email'}
              </TextButton>
            )}
          </div>

          {purpose !== 'create' && (
            <p className="border-t border-line pt-5 text-center text-subheadline text-ink-soft">
              New to Alárinà?{' '}
              <TextButton onClick={() => choose('create')}>Create an account</TextButton>
            </p>
          )}
        </>
      )}

      {step === 'code' && (
        <>
          <div>
            <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
              Check your {method === 'EMAIL' ? 'email' : 'messages'}
            </h1>
            <p className="mt-2 text-ink-soft">
              Code sent to <span className="font-medium text-ink">{sentTo}</span>.{' '}
              <TextButton onClick={() => setStep('start')}>Change</TextButton>
            </p>
          </div>
          <TextField
            id="code"
            label="6-digit code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            autoFocus
          />
          {setsPassword &&
            passwordField(
              'new-password',
              purpose === 'reset' ? 'New password' : 'Choose a password',
              'new-password',
            )}
          {errorLine}
          <Button
            type="submit"
            busy={busy}
            disabled={code.length !== 6 || (setsPassword && !password)}
          >
            Continue
          </Button>
          <Button
            type="button"
            variant="quiet"
            disabled={resendIn > 0 || busy}
            onClick={() => void requestCode()}
          >
            {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
          </Button>
          {showDevHint && (
            <p className="rounded-xl border border-dashed border-sage/50 bg-sand p-3 text-subheadline text-sage">
              Development: read the code at{' '}
              <a
                className="underline"
                href={method === 'EMAIL' ? '/api/v1/dev/email-outbox' : '/api/v1/dev/sms-outbox'}
                target="_blank"
                rel="noreferrer"
              >
                {method === 'EMAIL' ? '/api/v1/dev/email-outbox' : '/api/v1/dev/sms-outbox'}
              </a>
            </p>
          )}
        </>
      )}

      {step === 'consent' && (
        <>
          <div>
            <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
              {isNewAccount ? 'One last step' : 'Our terms have changed'}
            </h1>
            <p className="mt-2 text-ink-soft">
              An account doesn&apos;t make you visible or sign you up for matchmaking.
            </p>
          </div>
          <ConsentBoxes
            adult={confirmAdult}
            onAdult={setConfirmAdult}
            terms={acceptTerms}
            onTerms={setAcceptTerms}
          />
          {errorLine}
          <Button type="submit" busy={busy} disabled={!acceptTerms || !confirmAdult}>
            {isNewAccount ? 'Create account' : 'Continue'}
          </Button>
        </>
      )}

      {step === 'unavailable' && (
        <>
          <div>
            <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
              This account is suspended
            </h1>
            <p className="mt-2 text-ink-soft">
              {appealToken || appealStatus
                ? 'If you think this was a mistake, you can ask once for a different reviewer to look again.'
                : "This account can't sign in right now. Please contact support."}
            </p>
          </div>
          {appealStatus && (
            <p role="status" className="rounded-xl bg-sand p-4 text-ink">
              Your appeal: {APPEAL_STATUS_LABELS[appealStatus]}
              {appealStatus === 'RECEIVED'
                ? '. We will let you know if your account is reinstated.'
                : '.'}
            </p>
          )}
          {appealToken && (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="appeal" className="text-subheadline font-medium text-ink">
                  Why should the decision be looked at again?
                </label>
                <textarea
                  id="appeal"
                  rows={5}
                  maxLength={MAX_APPEAL_DETAILS}
                  value={appealText}
                  onChange={(e) => setAppealText(e.target.value)}
                  aria-describedby="appeal-hint"
                  className="rounded-2xl border border-line bg-white px-4 py-3 text-body text-ink focus:border-clay focus:outline-none"
                />
                <p id="appeal-hint" className="text-subheadline text-ink-soft">
                  At least {MIN_APPEAL_DETAILS} characters. Only safety reviewers read this, and we
                  never tell you who reported you.
                </p>
              </div>
              {errorLine}
              <Button
                type="submit"
                busy={busy}
                disabled={appealText.trim().length < MIN_APPEAL_DETAILS}
              >
                Send appeal
              </Button>
            </>
          )}
        </>
      )}
    </form>
  );
}

function TextButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="font-semibold text-clay underline-offset-4 hover:underline"
    >
      {children}
    </button>
  );
}

/** The two confirmations every new account gives itself (ADR 0007). */
export function ConsentBoxes({
  adult,
  onAdult,
  terms,
  onTerms,
}: {
  adult: boolean;
  onAdult: (v: boolean) => void;
  terms: boolean;
  onTerms: (v: boolean) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="sr-only">Required confirmations</legend>
      <Checkbox id="adult" checked={adult} onChange={onAdult}>
        I am 18 or older.
      </Checkbox>
      <Checkbox id="terms" checked={terms} onChange={onTerms}>
        I agree to the{' '}
        <Link href="/legal" target="_blank" className="text-clay underline underline-offset-4">
          Terms and Privacy Notice
        </Link>
        .
      </Checkbox>
    </fieldset>
  );
}

function Checkbox({
  id,
  checked,
  onChange,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-ink">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 size-5 shrink-0 accent-[var(--color-clay)]"
      />
      <span>{children}</span>
    </label>
  );
}
