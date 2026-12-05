'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  ACQUAINTANCE_DURATIONS,
  ANONYMOUS_CHANNELS,
  ANONYMOUS_SENDER,
  NOMINEE_RELATIONSHIPS,
  type NomineeRelationship,
  normalizeEmail,
  normalizeNigerianPhone,
  type CreateNominationResponse,
  type InvitationChannel,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button, TextField } from '@/components/ui';
import { SharePanel } from '@/components/share-panel';
import { CheckIcon } from '@/components/icons';
import { Checkbox } from '@/components/form';
import { useContactChannels } from '@/lib/channels';

const MESSAGE_MAX = 500;

export function NominateForm() {
  const router = useRouter();
  const [nomineeName, setNomineeName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [relationship, setRelationship] = useState('');
  const [acquaintance, setAcquaintance] = useState('');
  const [message, setMessage] = useState('');
  const [hideMyName, setHideMyName] = useState(false);
  const [channel, setChannel] = useState<InvitationChannel>('EMAIL');
  // WhatsApp and SMS invitations are accepted with an SMS code, so both are hidden while SMS
  // is switched off (ADR 0024). Email is then the only way, and no choice is shown.
  const { sms } = useContactChannels();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<CreateNominationResponse>();
  // A WhatsApp message comes from your own number, so staying unnamed only works by email or text.
  const canHide = ANONYMOUS_CHANNELS.includes(channel);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!nomineeName.trim()) next.nomineeName = "Enter your friend's first name.";
    if (channel === 'EMAIL') {
      if (!normalizeEmail(email))
        next.email = 'Enter a valid email address, e.g. tolu@example.com.';
    } else if (!normalizeNigerianPhone(phone)) {
      next.phone = 'Enter a valid Nigerian mobile number, e.g. 0803 123 4567.';
    }
    if (!relationship) next.relationship = 'Choose how you know them.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(undefined);
    if (!validate()) return;
    setBusy(true);
    try {
      const res = await api<CreateNominationResponse>('/nominations', {
        method: 'POST',
        body: {
          nomineeName,
          ...(channel === 'EMAIL' ? { email } : { phone }),
          relationship,
          ...(acquaintance ? { acquaintance } : {}),
          ...(message.trim() ? { message } : {}),
          channel,
          ...(hideMyName && canHide ? { hideMyName: true } : {}),
        },
      });
      setDone(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.replace('/sign-in');
      else setFormError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
            Thank you for thinking of {done.nomination.nomineeName}
          </h1>
          <p className="mt-2 text-ink-soft">
            {done.share
              ? 'Your invitation is ready.'
              : done.nomination.channel === 'EMAIL'
                ? "We'll email them a private invitation shortly."
                : "We'll text them a private invitation shortly. They'll see it comes from you."}
          </p>
        </div>
        {done.share && <SharePanel share={done.share} nomineeName={done.nomination.nomineeName} />}
        <p className="rounded-xl bg-sand p-4 text-subheadline leading-relaxed text-ink-soft">
          You&apos;ll see that they&apos;ve responded, but not their answer.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href="/home"
            className="inline-flex min-h-12 items-center justify-center rounded-full glass px-6 text-subheadline font-semibold text-ink transition-transform hover:bg-white/80 active:scale-[0.97]"
          >
            Done
          </Link>
          <Button
            variant="quiet"
            onClick={() => {
              setDone(undefined);
              setNomineeName('');
              setPhone('');
              setEmail('');
              setRelationship('');
              setAcquaintance('');
              setMessage('');
              setHideMyName(false);
            }}
          >
            Nominate someone else
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-5">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Nominate a friend
        </h1>
        <p className="mt-2 text-ink-soft">Nothing happens unless your friend says yes.</p>
      </div>

      <TextField
        id="nomineeName"
        label="Friend's first name"
        autoComplete="off"
        maxLength={40}
        value={nomineeName}
        onChange={(e) => setNomineeName(e.target.value)}
        error={errors.nomineeName}
      />
      {sms && (
        <fieldset>
          <legend className="mb-2 px-1 text-footnote font-medium uppercase tracking-wide text-ink-soft">
            How should it reach them?
          </legend>
          <div className="glass divide-y divide-ink/[0.08] overflow-hidden rounded-[14px]">
            <ChannelOption
              checked={channel === 'EMAIL'}
              onSelect={() => setChannel('EMAIL')}
              title="Alárinà sends an email"
              body="A short, discreet email that says it comes from you. Only they get the link."
            />
            <ChannelOption
              checked={channel === 'WHATSAPP_LINK'}
              onSelect={() => setChannel('WHATSAPP_LINK')}
              title="I'll send it on WhatsApp"
              body="You get a private link to send yourself. It feels personal and stays discreet."
            />
            <ChannelOption
              checked={channel === 'SMS'}
              onSelect={() => setChannel('SMS')}
              title="Alárinà sends a text message"
              body="A short, discreet SMS that says it comes from you."
            />
          </div>
        </fieldset>
      )}

      {channel === 'EMAIL' ? (
        <TextField
          id="email"
          label="Their email address"
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="tolu@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
          hint={
            sms
              ? 'Only used to invite them. We never tell you whether they already use Alárinà.'
              : 'Only they get the link.'
          }
        />
      ) : (
        <TextField
          id="phone"
          label="Their mobile number"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="0803 123 4567"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={errors.phone}
          hint="Only used to invite them. We never tell you whether they already use Alárinà."
        />
      )}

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
          aria-describedby="message-hint"
          className="rounded-2xl border border-line bg-white px-4 py-3 text-body text-ink placeholder:text-ink-soft/60 focus:border-clay focus:outline-none"
        />
        <p id="message-hint" className="text-subheadline text-ink-soft">
          Only your friend sees this. {MESSAGE_MAX - message.length} characters left.
        </p>
      </div>

      <fieldset className="flex flex-col gap-2 rounded-2xl bg-sand p-4">
        <legend className="sr-only">Your name on the invitation</legend>
        {canHide ? (
          <>
            <Checkbox id="hideMyName" checked={hideMyName} onChange={setHideMyName}>
              Don&apos;t tell them it was me
            </Checkbox>
            <p className="pl-8 text-subheadline text-ink-soft">
              {hideMyName
                ? `It will say "${ANONYMOUS_SENDER[(relationship || 'FRIEND') as NomineeRelationship]} sent you a private invitation". Leave your name out of the note. Alárinà still keeps a private record.`
                : 'Your first name is shown on the invitation.'}
            </p>
          </>
        ) : (
          <p className="text-subheadline text-ink-soft">
            WhatsApp comes from your own number, so your name is shown.
          </p>
        )}
      </fieldset>

      {formError && (
        <p role="alert" className="rounded-xl bg-danger/10 p-3 text-subheadline text-danger">
          {formError}
        </p>
      )}
      <Button type="submit" busy={busy}>
        Create invitation
      </Button>
    </form>
  );
}

function SelectField({
  id,
  label,
  value,
  onChange,
  error,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-subheadline font-medium text-ink">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="min-h-12 rounded-2xl border border-line bg-white px-4 text-body text-ink focus:border-clay focus:outline-none"
      >
        {children}
      </select>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-subheadline text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function ChannelOption({
  checked,
  onSelect,
  title,
  body,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  body: string;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-3 transition-colors active:bg-ink/[0.04] has-[:focus-visible]:bg-ink/[0.04]">
      <input
        type="radio"
        name="channel"
        checked={checked}
        onChange={onSelect}
        className="sr-only"
      />
      <span className="min-w-0 flex-1">
        <span className="block text-body leading-snug text-ink">{title}</span>
        <span className="block text-subheadline leading-snug text-ink-soft">{body}</span>
      </span>
      <CheckIcon
        aria-hidden="true"
        size={20}
        className={`shrink-0 text-coral transition-opacity ${checked ? 'opacity-100' : 'opacity-0'}`}
      />
    </label>
  );
}
