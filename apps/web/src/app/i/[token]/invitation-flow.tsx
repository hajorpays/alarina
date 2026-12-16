'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { senderLabel, type AcceptCodeSent, type InvitationView } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { describeDevice } from '@/lib/format';
import { Button, TextField } from '@/components/ui';

type Step = 'intro' | 'email' | 'code' | 'consent' | 'decline' | 'declined';

export function InvitationFlow({ token }: { token: string }) {
  const router = useRouter();
  const [invite, setInvite] = useState<InvitationView>();
  const [loadError, setLoadError] = useState<string>();
  const [step, setStep] = useState<Step>('intro');
  const [sentTo, setSentTo] = useState<string>();
  const [code, setCode] = useState('');
  const [letNominatorKnow, setLetNominatorKnow] = useState(false);
  const [confirmAdult, setConfirmAdult] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [doNotContactAgain, setDoNotContactAgain] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const byLink = invite?.contactKind === 'LINK';
  const byEmail = invite?.contactKind === 'EMAIL' || byLink;
  // A shared link (ADR 0045): you sign up with your own email.
  const [email, setEmail] = useState('');

  useEffect(() => {
    api<InvitationView>('/invitations/view', { method: 'POST', body: { token } })
      .then(setInvite)
      .catch((e: unknown) =>
        setLoadError(e instanceof ApiError ? e.message : 'Something went wrong.'),
      );
  }, [token]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const guard = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }, []);

  const sendCode = () =>
    guard(async () => {
      const res = await api<AcceptCodeSent>('/invitations/accept/code', {
        method: 'POST',
        body: { token, ...(byLink ? { email: email.trim() } : {}) },
      });
      setSentTo(res.sentTo);
      setResendIn(res.resendAfterSeconds);
      setCode('');
      setStep('code');
    });

  async function accept(withConsent: boolean) {
    setBusy(true);
    setError(undefined);
    try {
      await api('/invitations/accept', {
        method: 'POST',
        body: {
          token,
          code,
          ...(byLink ? { email: email.trim() } : {}),
          letNominatorKnow,
          deviceLabel: describeDevice(),
          ...(withConsent ? { acceptTerms, confirmAdult } : {}),
        },
      });
      router.replace('/home?welcome=1');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CONSENT_REQUIRED') setStep('consent');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const decline = () =>
    guard(async () => {
      await api('/invitations/decline', { method: 'POST', body: { token, doNotContactAgain } });
      setStep('declined');
    });

  if (loadError) {
    return <Notice title="This link isn't working">{loadError}</Notice>;
  }
  if (!invite) return <p className="py-12 text-ink-soft">Opening your invitation…</p>;

  // The nominator may have chosen not to be named: then we say only how they know you.
  const named = invite.nominatorName !== null;
  const sender = senderLabel(invite.nominatorName, invite.relationship);
  const senderInline = named ? sender : sender.charAt(0).toLowerCase() + sender.slice(1);
  const them = invite.nominatorName ?? 'the person who invited you';
  const Them = invite.nominatorName ?? 'The person who invited you';

  if (step === 'declined') {
    return (
      <Notice title="Thank you for letting us know">
        {doNotContactAgain
          ? "We won't send you MyAlárinà invitations again. "
          : 'This invitation is closed. '}
        We won&apos;t tell {them} that you declined — they&apos;ll only see that you responded.
      </Notice>
    );
  }
  if (invite.state === 'ACCEPTED') {
    return (
      <Notice title="You've already accepted">
        <Link href="/sign-in" className="text-clay underline underline-offset-4">
          Sign in
        </Link>{' '}
        to continue.
      </Notice>
    );
  }
  if (invite.state !== 'OPEN') {
    return (
      <Notice
        title={
          invite.state === 'EXPIRED' ? 'This invitation has expired' : 'This invitation is closed'
        }
      >
        If you&apos;d still like to join, you can{' '}
        {named ? `ask ${invite.nominatorName} to invite you again, or ` : ''}create an account
        yourself from the{' '}
        <Link href="/" className="text-clay underline underline-offset-4">
          home page
        </Link>
        .
      </Notice>
    );
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'email') void sendCode();
    else if (step === 'code') void accept(false);
    else if (step === 'consent') void accept(true);
    else if (step === 'decline') void decline();
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      {step === 'intro' && invite.circle && (
        <CircleIntro
          token={token}
          circleName={invite.circle.name}
          heading={`${invite.nomineeName ? `${invite.nomineeName}, ` : ''}${sender} invited you to ${invite.circle.name}.`}
          message={invite.personalMessage}
          sender={sender}
          emailMasked={invite.emailMasked}
          expiresAt={invite.expiresAt}
          onDecline={() => setStep('decline')}
        />
      )}

      {step === 'intro' && !invite.circle && (
        <>
          <div>
            <p className="text-footnote font-semibold uppercase tracking-[0.14em] text-adire">
              A private invitation
            </p>
            <h1 className="mt-3 font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
              {invite.nomineeName ? `${invite.nomineeName}, ${senderInline}` : sender} thought of
              you.
            </h1>
            {!named && (
              <p className="mt-3 text-ink-soft">
                They chose not to share their name. MyAlárinà knows who sent it.
              </p>
            )}
          </div>
          {invite.personalMessage && (
            <blockquote className="rounded-2xl border-l-4 border-clay bg-white p-5 text-lg leading-relaxed text-ink">
              “{invite.personalMessage}”
              <footer className="mt-2 text-subheadline text-ink-soft">— {sender}</footer>
            </blockquote>
          )}
          <div className="space-y-3 leading-relaxed text-ink-soft">
            <p>
              MyAlárinà is a private introduction service. Introductions happen only when both people
              say yes.
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>There are no public profiles, and nobody can browse or search for you.</li>
              <li>Accepting creates a private account. Matchmaking is a separate choice.</li>
              <li>{Them} won&apos;t see your answer unless you choose to tell them.</li>
            </ul>
          </div>
          {error && (
            <p role="alert" className="text-subheadline text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-3">
            <Button type="button" busy={busy} onClick={() => (byLink ? setStep('email') : void sendCode())}>
              Accept privately
            </Button>
            <Button type="button" variant="secondary" onClick={() => setStep('decline')}>
              No, thank you
            </Button>
          </div>
          <p className="text-subheadline text-ink-soft">
            Open until {new Date(invite.expiresAt).toLocaleDateString('en-NG')}.
          </p>
        </>
      )}

      {step === 'email' && (
        <>
          <div>
            <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
              Your email
            </h1>
            <p className="mt-2 text-ink-soft">
              We&apos;ll send you a 6-digit code. This is how you&apos;ll sign in.
            </p>
          </div>
          <TextField
            id="email"
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={error}
            autoFocus
          />
          <Button type="submit" busy={busy} disabled={!email.includes('@')}>
            Send code
          </Button>
          <Button type="button" variant="quiet" onClick={() => setStep('intro')}>
            Back
          </Button>
        </>
      )}

      {step === 'code' && (
        <>
          <div>
            <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
              Confirm it&apos;s you
            </h1>
            <p className="mt-2 text-ink-soft">
              {byLink
                ? 'We emailed a 6-digit code to'
                : byEmail
                ? `We emailed a 6-digit code to the address ${them} used`
                : `We sent a 6-digit code to the number ${them} used`}
              {sentTo ? (
                <>
                  {' ('}
                  <span className="font-medium text-ink">{sentTo}</span>)
                </>
              ) : null}
              .{byEmail ? ' This email address will be how you sign in.' : ''}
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
            error={error}
            autoFocus
          />
          <Checkbox id="share" checked={letNominatorKnow} onChange={setLetNominatorKnow}>
            Let {them} know I joined <span className="text-ink-soft">(optional)</span>
          </Checkbox>
          <Button type="submit" busy={busy} disabled={code.length !== 6}>
            Continue
          </Button>
          <Button
            type="button"
            variant="quiet"
            disabled={resendIn > 0 || busy}
            onClick={() => void sendCode()}
          >
            {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
          </Button>
          {!byLink && (
          <p className="text-subheadline text-ink-soft">
            {byEmail
              ? 'Not your address any more? Then this invitation isn’t for you — you can still '
              : 'Not your number any more? Then this invitation isn’t for this phone — you can still '}
            <Link href="/sign-in" className="text-clay underline underline-offset-4">
              create an account yourself
            </Link>
            .
          </p>
          )}
        </>
      )}

      {step === 'consent' && (
        <>
          <div>
            <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
              One last step
            </h1>
            <p className="mt-2 text-ink-soft">
              Your account stays private and doesn&apos;t sign you up for matchmaking.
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
            <p role="alert" className="text-subheadline text-danger">
              {error}
            </p>
          )}
          <Button type="submit" busy={busy} disabled={!acceptTerms || !confirmAdult}>
            Accept invitation
          </Button>
        </>
      )}

      {step === 'decline' && (
        <>
          <div>
            <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
              No problem at all
            </h1>
            <p className="mt-2 text-ink-soft">
              We&apos;ll close this invitation. {Them} will only see that you responded — never that
              you declined.
            </p>
          </div>
          <Checkbox id="dnc" checked={doNotContactAgain} onChange={setDoNotContactAgain}>
            Don&apos;t send me MyAlárinà invitations again, from anyone.
          </Checkbox>
          {error && (
            <p role="alert" className="text-subheadline text-danger">
              {error}
            </p>
          )}
          <Button type="submit" busy={busy}>
            Decline invitation
          </Button>
          <Button type="button" variant="quiet" onClick={() => setStep('intro')}>
            Go back
          </Button>
        </>
      )}
    </form>
  );
}

/** Where the app can be downloaded once it's published. Unset: "coming soon". */
const STORES = [
  { label: 'App Store', href: process.env.NEXT_PUBLIC_APP_STORE_URL },
  { label: 'Google Play', href: process.env.NEXT_PUBLIC_PLAY_STORE_URL },
];

/**
 * A circle invite (ADR 0037): joining happens in the app. Open it if installed, or get it from
 * the store and sign up with the invited address, where the invite will be waiting.
 */
function CircleIntro({
  token,
  circleName,
  heading,
  message,
  sender,
  emailMasked,
  expiresAt,
  onDecline,
}: {
  token: string;
  circleName: string;
  heading: string;
  message: string | null;
  sender: string;
  emailMasked: string | null;
  expiresAt: string;
  onDecline: () => void;
}) {
  const live = STORES.filter((s) => s.href);
  return (
    <>
      <div>
        <p className="text-footnote font-semibold uppercase tracking-[0.14em] text-adire">
          A private invitation
        </p>
        <h1 className="mt-3 font-title text-[2.5rem] leading-[1.05] sm:text-5xl text-ink">{heading}</h1>
      </div>
      {message && (
        <blockquote className="rounded-2xl border-l-4 border-clay bg-white p-5 text-lg leading-relaxed text-ink">
          “{message}”
          <footer className="mt-2 text-subheadline text-ink-soft">— {sender}</footer>
        </blockquote>
      )}
      <ol className="list-decimal space-y-1 pl-5 leading-relaxed text-ink-soft">
        <li>Get the MyAlárinà app.</li>
        <li>
          Sign up with {emailMasked ? <span className="font-medium text-ink">{emailMasked}</span> : 'this email address'}.
          Your invite will be waiting.
        </li>
        <li>Add your details and a photo, then join {circleName}.</li>
      </ol>
      <div className="flex flex-col gap-3">
        <a
          href={`alarina://i/${token}`}
          className="inline-flex h-12 items-center justify-center rounded-full bg-ink px-6 font-semibold text-white"
        >
          Open in the app
        </a>
        {live.length ? (
          <div className="flex gap-3">
            {live.map((s) => (
              <a
                key={s.label}
                href={s.href}
                className="inline-flex h-12 flex-1 items-center justify-center rounded-full border border-ink/15 bg-white px-4 font-semibold text-ink"
              >
                {s.label}
              </a>
            ))}
          </div>
        ) : (
          <p className="text-subheadline text-ink-soft">Coming soon to the App Store and Google Play.</p>
        )}
        <Button type="button" variant="secondary" onClick={onDecline}>
          No, thank you
        </Button>
      </div>
      <p className="text-subheadline text-ink-soft">
        Only you can see this. The link works until {new Date(expiresAt).toLocaleDateString('en-NG')}.
      </p>
    </>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-8">
      <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">{title}</h1>
      <p className="mt-3 leading-relaxed text-ink-soft">{children}</p>
    </div>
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
