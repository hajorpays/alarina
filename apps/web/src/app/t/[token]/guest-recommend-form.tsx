'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ACQUAINTANCE_DURATIONS,
  ANONYMOUS_SENDER,
  MAX_RECOMMENDATION_NOTE,
  NOMINEE_RELATIONSHIPS,
  normalizeEmail,
  type CreateGuestRecommendationResponse,
  type NomineeRelationship,
  type OtpRequestResponse,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button, TextField } from '@/components/ui';
import { Checkbox, FormError, SelectField } from '@/components/form';

/**
 * Recommend a friend through their recommender link, without an account (ADR 0030): write it,
 * confirm your email with a code, agree to the terms. A private link lets you withdraw it.
 */
export function GuestRecommendForm({
  token,
  participantName,
  showDevHint,
}: {
  token: string;
  participantName: string;
  showDevHint: boolean;
}) {
  const [step, setStep] = useState<'form' | 'confirm' | 'done'>('form');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [relationship, setRelationship] = useState('');
  const [acquaintance, setAcquaintance] = useState('');
  const [note, setNote] = useState('');
  const [hideMyName, setHideMyName] = useState(false);
  const [code, setCode] = useState('');
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [done, setDone] = useState<CreateGuestRecommendationResponse>();

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = 'Enter your first name.';
    if (!normalizeEmail(email)) next.email = 'Enter a valid email address.';
    if (!relationship) next.relationship = 'Choose how you know them.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function sendCode() {
    setFormError(undefined);
    setBusy(true);
    try {
      const res = await api<OtpRequestResponse>('/guest/recommendations/code', {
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
      const res = await api<CreateGuestRecommendationResponse>('/guest/recommendations', {
        method: 'POST',
        body: {
          token,
          email,
          code,
          name,
          relationship,
          ...(acquaintance ? { acquaintance } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(hideMyName ? { hideMyName: true } : {}),
          confirmAdult: adult,
          acceptTerms: terms,
        },
      });
      setDone(res);
      setStep('done');
    } catch (e) {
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
        <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">Thank you</h1>
        <p className="text-ink-soft">
          {participantName} decides whether to use it. You won&apos;t be told either way.
        </p>
        <p className="rounded-2xl bg-sand p-4 text-subheadline text-ink-soft">
          We&apos;ve emailed you a private link to withdraw it later.
        </p>
        <Link
          href={done.manageUrl.replace(/^https?:\/\/[^/]+/, '')}
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-6 font-semibold text-white"
        >
          View it now
        </Link>
      </div>
    );
  }

  if (step === 'confirm') {
    return (
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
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
            <Link href="/legal" target="_blank" className="text-clay underline underline-offset-4">
              Terms and Privacy Notice
            </Link>
            .
          </Checkbox>
        </fieldset>
        <FormError message={formError} />
        <Button type="submit" busy={busy} disabled={code.length !== 6 || !adult || !terms}>
          Send recommendation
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
      </form>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div>
        <p className="text-footnote font-semibold uppercase tracking-[0.14em] text-adire">
          Recommendation
        </p>
        <h1 className="mt-3 font-title text-[2.75rem] leading-[1.02] text-ink sm:text-5xl">
          Recommend {participantName}
        </h1>
        <p className="mt-2 text-ink-soft">
          No account needed. {participantName} decides whether to use it.
        </p>
      </div>
      <TextField
        id="name"
        label="Your first name"
        autoComplete="given-name"
        maxLength={40}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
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
        <label htmlFor="note" className="text-subheadline font-medium text-ink">
          What should people know about them? (optional)
        </label>
        <textarea
          id="note"
          rows={4}
          maxLength={MAX_RECOMMENDATION_NOTE}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Only what you know first-hand, nothing private."
          className="rounded-2xl border border-line bg-white px-4 py-3 text-body text-ink placeholder:text-ink-soft/60 focus:border-clay focus:outline-none"
        />
      </div>
      <div className="flex flex-col gap-2 rounded-2xl bg-sand p-4">
        <Checkbox id="hideMyName" checked={hideMyName} onChange={setHideMyName}>
          Don&apos;t show my name to {participantName}
        </Checkbox>
        {hideMyName && (
          <p className="pl-8 text-subheadline text-ink-soft">
            It will show as from &ldquo;
            {ANONYMOUS_SENDER[(relationship || 'FRIEND') as NomineeRelationship].toLowerCase()}
            &rdquo;. MyAlárinà still keeps a private record.
          </p>
        )}
      </div>
      <FormError message={formError} />
      <Button type="submit" busy={busy}>
        Continue
      </Button>
    </form>
  );
}
