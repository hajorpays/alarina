'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ACQUAINTANCE_DURATIONS,
  ANONYMOUS_SENDER,
  NOMINEE_RELATIONSHIPS,
  normalizeEmail,
  type CreateGuestNominationResponse,
  type NomineeRelationship,
  type OtpRequestResponse,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button, TextField } from '@/components/ui';
import { Checkbox, FormError, SelectField } from '@/components/form';
import { memberAppUrl } from '@/lib/member-app';

const MESSAGE_MAX = 500;

/**
 * Nominate a friend with no account (ADR 0030): fill in the invitation, confirm your own
 * email with a code, agree to the terms, done. A private link lets you check on it later.
 */
export function GuestNominateForm({ showDevHint }: { showDevHint: boolean }) {
  const [step, setStep] = useState<'form' | 'confirm' | 'done'>('form');
  const [nominatorName, setNominatorName] = useState('');
  const [email, setEmail] = useState('');
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeEmail, setNomineeEmail] = useState('');
  const [relationship, setRelationship] = useState('');
  const [acquaintance, setAcquaintance] = useState('');
  const [message, setMessage] = useState('');
  const [hideMyName, setHideMyName] = useState(false);
  const [code, setCode] = useState('');
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [done, setDone] = useState<CreateGuestNominationResponse>();

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!nominatorName.trim()) next.nominatorName = 'Enter your first name.';
    if (!normalizeEmail(email)) next.email = 'Enter a valid email address.';
    if (!nomineeName.trim()) next.nomineeName = "Enter your friend's first name.";
    if (!normalizeEmail(nomineeEmail)) next.nomineeEmail = 'Enter a valid email address.';
    else if (normalizeEmail(nomineeEmail) === normalizeEmail(email))
      next.nomineeEmail = "That's your own email.";
    if (!relationship) next.relationship = 'Choose how you know them.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function sendCode() {
    setFormError(undefined);
    setBusy(true);
    try {
      const res = await api<OtpRequestResponse>('/guest/nominations/code', {
        method: 'POST',
        body: { email },
      });
      setResendIn(res.resendAfterSeconds);
      setCode('');
      setStep('confirm');
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setFormError(undefined);
    setBusy(true);
    try {
      const res = await api<CreateGuestNominationResponse>('/guest/nominations', {
        method: 'POST',
        body: {
          email,
          code,
          nominatorName,
          nomineeName,
          nomineeEmail,
          relationship,
          ...(acquaintance ? { acquaintance } : {}),
          ...(message.trim() ? { message } : {}),
          ...(hideMyName ? { hideMyName: true } : {}),
          confirmAdult: adult,
          acceptTerms: terms,
        },
      });
      setDone(res);
      setStep('done');
    } catch (e) {
      // A refusal about the invitation itself (duplicate, limit) is fixed on the form.
      if (e instanceof ApiError && e.code !== 'OTP_INVALID' && e.status !== 401) setStep('form');
      setFormError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'form') {
      if (validate()) void sendCode();
    } else if (step === 'confirm') void submit();
  };

  if (step === 'done' && done) {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
          Invitation sent
        </h1>
        <p className="text-ink-soft">
          Thank you for thinking of {done.nomination.nomineeName}. They decide for themselves.
        </p>
        <p className="rounded-2xl bg-sand p-4 text-subheadline text-ink-soft">
          We&apos;ve emailed you a private link to check on it or withdraw it.
        </p>
        <Link
          href={done.manageUrl.replace(/^https?:\/\/[^/]+/, '')}
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-6 font-semibold text-white"
        >
          View it now
        </Link>
        <Link href="/" className="text-center text-subheadline font-semibold text-clay">
          Back to MyAlárinà
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {step === 'form' && (
        <>
          <div>
            <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
              Nominate a friend
            </h1>
            <p className="mt-2 text-ink-soft">
              No account needed. Nothing happens unless they say yes.
            </p>
          </div>

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-1 text-footnote font-semibold uppercase tracking-wide text-ink-soft">
              You
            </legend>
            <TextField
              id="nominatorName"
              label="Your first name"
              autoComplete="given-name"
              maxLength={40}
              value={nominatorName}
              onChange={(e) => setNominatorName(e.target.value)}
              error={errors.nominatorName}
            />
            <TextField
              id="email"
              label="Your email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
              hint="We'll send you a code to confirm it."
            />
          </fieldset>

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-1 text-footnote font-semibold uppercase tracking-wide text-ink-soft">
              Your friend
            </legend>
            <TextField
              id="nomineeName"
              label="Their first name"
              autoComplete="off"
              maxLength={40}
              value={nomineeName}
              onChange={(e) => setNomineeName(e.target.value)}
              error={errors.nomineeName}
            />
            <TextField
              id="nomineeEmail"
              label="Their email"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={nomineeEmail}
              onChange={(e) => setNomineeEmail(e.target.value)}
              error={errors.nomineeEmail}
            />
            <SelectField
              id="relationship"
              label="How do you know them?"
              value={relationship}
              onChange={setRelationship}
              error={errors.relationship}
            >
              <option value="">Choose one</option>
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
              onChange={setAcquaintance}
            >
              <option value="">Prefer not to say</option>
              {Object.entries(ACQUAINTANCE_DURATIONS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </SelectField>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="message" className="text-subheadline font-medium text-ink">
                A personal note (optional)
              </label>
              <textarea
                id="message"
                rows={3}
                maxLength={MESSAGE_MAX}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Why you thought of them…"
                className="rounded-2xl border border-line bg-white px-4 py-3 text-body text-ink placeholder:text-ink-soft/60 focus:border-clay focus:outline-none"
              />
            </div>
          </fieldset>

          <div className="flex flex-col gap-2 rounded-2xl bg-sand p-4">
            <Checkbox id="hideMyName" checked={hideMyName} onChange={setHideMyName}>
              Don&apos;t tell them it was me
            </Checkbox>
            {hideMyName && (
              <p className="pl-8 text-subheadline text-ink-soft">
                It will say &ldquo;
                {ANONYMOUS_SENDER[(relationship || 'FRIEND') as NomineeRelationship]} sent you a
                private invitation&rdquo;. MyAlárinà still keeps a private record.
              </p>
            )}
          </div>

          <FormError message={formError} />
          <Button type="submit" busy={busy}>
            Continue
          </Button>
          <p className="text-center text-subheadline text-ink-soft">
            Have an account?{' '}
            <Link href={memberAppUrl('/nominate')} className="font-semibold text-clay">
              Sign in
            </Link>
          </p>
        </>
      )}

      {step === 'confirm' && (
        <>
          <div>
            <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
              Confirm it&apos;s you
            </h1>
            <p className="mt-2 text-ink-soft">
              Code sent to <span className="font-medium text-ink">{email.trim()}</span>.{' '}
              <button
                type="button"
                className="font-semibold text-clay"
                onClick={() => setStep('form')}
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
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            autoFocus
          />
          <fieldset className="flex flex-col gap-4">
            <legend className="sr-only">Required confirmations</legend>
            <Checkbox id="adult" checked={adult} onChange={setAdult}>
              I am 18 or older.
            </Checkbox>
            <Checkbox id="terms" checked={terms} onChange={setTerms}>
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
          <FormError message={formError} />
          <Button type="submit" busy={busy} disabled={code.length !== 6 || !adult || !terms}>
            Send invitation
          </Button>
          <Button
            type="button"
            variant="quiet"
            disabled={resendIn > 0 || busy}
            onClick={() => void sendCode()}
          >
            {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
          </Button>
          {showDevHint && (
            <p className="rounded-xl border border-dashed border-sage/50 bg-sand p-3 text-subheadline text-sage">
              Development: read the code at{' '}
              <a
                className="underline"
                href="/api/v1/dev/email-outbox"
                target="_blank"
                rel="noreferrer"
              >
                /api/v1/dev/email-outbox
              </a>
            </p>
          )}
        </>
      )}
    </form>
  );
}
