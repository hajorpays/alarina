'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { normalizeNigerianPhone, type OtpRequestResponse } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button, TextField } from '@/components/ui';

type Step = 'phone' | 'code' | 'consent';

export function SignInFlow({ showDevHint }: { showDevHint: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [isNewAccount, setIsNewAccount] = useState(true);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [confirmAdult, setConfirmAdult] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  async function requestCode() {
    setError(undefined);
    if (!normalizeNigerianPhone(phone)) {
      setError('Enter a valid Nigerian mobile number, e.g. 0803 123 4567.');
      return;
    }
    setBusy(true);
    try {
      const res = await api<OtpRequestResponse>('/auth/otp/request', {
        method: 'POST',
        body: { phone },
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
    setBusy(true);
    try {
      await api('/auth/otp/verify', {
        method: 'POST',
        body: {
          phone,
          code,
          ...(withConsent ? { acceptTerms, confirmAdult } : {}),
          deviceLabel: describeDevice(),
        },
      });
      router.replace('/home');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CONSENT_REQUIRED') {
        setIsNewAccount(e.body.isNewAccount === true);
        setStep('consent');
      } else {
        setError(e instanceof ApiError ? e.message : 'Something went wrong.');
      }
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'phone') void requestCode();
    else if (step === 'code') void verify(false);
    else void verify(true);
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      {step === 'phone' && (
        <>
          <div>
            <h1 className="font-display text-3xl text-ink">Welcome</h1>
            <p className="mt-2 text-ink-soft">
              Sign in or create your account with your phone number. We&apos;ll text you a code.
            </p>
          </div>
          <TextField
            id="phone"
            label="Mobile number"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0803 123 4567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={error}
            hint="Nigerian numbers only during the Lagos pilot."
            autoFocus
          />
          <Button type="submit" busy={busy}>
            Send code
          </Button>
        </>
      )}

      {step === 'code' && (
        <>
          <div>
            <h1 className="font-display text-3xl text-ink">Enter your code</h1>
            <p className="mt-2 text-ink-soft">
              We sent a 6-digit code to <span className="font-medium text-ink">{phone}</span>.{' '}
              <button
                type="button"
                className="text-clay underline underline-offset-4"
                onClick={() => setStep('phone')}
              >
                Change
              </button>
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
            error={error}
            autoFocus
          />
          <Button type="submit" busy={busy} disabled={code.length !== 6}>
            Continue
          </Button>
          <Button
            type="button"
            variant="quiet"
            disabled={resendIn > 0 || busy}
            onClick={() => void requestCode()}
          >
            {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
          </Button>
          {showDevHint && (
            <p className="rounded-xl border border-dashed border-sage/50 bg-sand p-3 text-sm text-sage">
              Development mode: no real SMS is sent. Read the code at{' '}
              <a
                className="underline"
                href="/api/v1/dev/sms-outbox"
                target="_blank"
                rel="noreferrer"
              >
                /api/v1/dev/sms-outbox
              </a>
              .
            </p>
          )}
        </>
      )}

      {step === 'consent' && (
        <>
          <div>
            <h1 className="font-display text-3xl text-ink">
              {isNewAccount ? 'Before we create your account' : 'Our terms have been updated'}
            </h1>
            <p className="mt-2 text-ink-soft">
              Creating an account does not make you visible to anyone, and it does not sign you up
              for matchmaking. You&apos;ll be asked separately if and when you want that.
            </p>
          </div>
          <fieldset className="flex flex-col gap-4">
            <legend className="sr-only">Required confirmations</legend>
            <Checkbox id="adult" checked={confirmAdult} onChange={setConfirmAdult}>
              I confirm I am 18 or older.
            </Checkbox>
            <Checkbox id="terms" checked={acceptTerms} onChange={setAcceptTerms}>
              I agree to the{' '}
              <Link
                href="/legal"
                target="_blank"
                className="text-clay underline underline-offset-4"
              >
                Terms and Privacy Notice
              </Link>
              .
            </Checkbox>
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" busy={busy} disabled={!acceptTerms || !confirmAdult}>
            {isNewAccount ? 'Create account' : 'Continue'}
          </Button>
        </>
      )}
    </form>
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

function describeDevice(): string | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'device';
  return `${browser} on ${os}`;
}
