'use client';

import { CheckCircle2, LogOut, ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { SIGN_OUT_REASONS, type SignOutReason } from '@alarina/shared';
import { useApiAction } from '@/lib/query';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { Button, Field, Input } from '@/components/ui/controls';
import { ErrorNote } from '@/components/ui/data';
import { Sheet } from '@/components/ui/sheet';
import { Tile, TileHead } from '@/components/ui/tile';
import { staffMessage, validContact } from './logic';

const REASONS = Object.entries(SIGN_OUT_REASONS) as [SignOutReason, string][];

/**
 * Sign a member out on every device (ADR 0020). The API answers with the same message whether or
 * not an account uses the number or email, and this shows exactly that message, so it can't be
 * used to look anyone up.
 */
export function SignOutMember() {
  const calm = useCalm();
  const [contact, setContact] = useState('');
  const [reason, setReason] = useState<SignOutReason | null>(null);
  const [confirmedCaller, setConfirmedCaller] = useState(false);
  const [asking, setAsking] = useState(false);
  const [touched, setTouched] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const action = useApiAction<{ phone: string; reason: SignOutReason }, { message: string }>('POST', '/admin/support/sign-out-everywhere');

  const contactOk = validContact(contact);
  const ready = contactOk && reason !== null && confirmedCaller;

  function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!ready) return;
    setResult(null);
    action.reset();
    setAsking(true);
  }

  function confirm() {
    if (!reason) return;
    action.mutate(
      { phone: contact.trim(), reason },
      {
        onSuccess: (res) => {
          setAsking(false);
          setResult(res.message);
          setContact('');
          setReason(null);
          setConfirmedCaller(false);
          setTouched(false);
        },
        onError: () => setAsking(false),
      },
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Tile>
        <TileHead title="Sign a member out everywhere" sub="For a lost phone or a suspected takeover." right={<LogOut className="size-5 text-fg-faint" />} />
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <Field
            label="Their mobile number or email"
            htmlFor="signout-contact"
            hint={touched && !contactOk ? 'Enter a Nigerian mobile number or an email address.' : 'Used once for this request; it isn’t logged.'}
          >
            <Input
              id="signout-contact"
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              value={contact}
              aria-invalid={touched && !contactOk}
              onChange={(e) => setContact(e.target.value)}
              placeholder="0803 000 0000 or name@example.com"
            />
          </Field>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-[12.5px] font-semibold text-fg-soft">Reason</legend>
            {REASONS.map(([value, label]) => {
              const on = reason === value;
              return (
                <label
                  key={value}
                  className={cn(
                    'relative flex cursor-pointer items-center gap-3 rounded-card px-3.5 py-3 text-[13.5px] transition-colors',
                    on ? 'text-fg' : 'glass text-fg-soft hover:text-fg',
                  )}
                >
                  {on && (
                    <motion.span
                      layoutId={calm ? undefined : 'support-signout-reason'}
                      className="absolute inset-0 rounded-card bg-accent-soft ring-1 ring-accent"
                      transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                    />
                  )}
                  <input
                    type="radio"
                    name="signout-reason"
                    value={value}
                    checked={on}
                    onChange={() => setReason(value)}
                    className="relative size-4 accent-[var(--accent)]"
                  />
                  <span className="relative">{label}</span>
                </label>
              );
            })}
            {touched && !reason && <span className="text-[12px] text-warn">Choose a reason.</span>}
          </fieldset>

          <label className="flex cursor-pointer items-start gap-3 text-[13px] text-fg-soft">
            <input
              type="checkbox"
              checked={confirmedCaller}
              onChange={(e) => setConfirmedCaller(e.target.checked)}
              className="mt-0.5 size-4 accent-[var(--accent)]"
            />
            <span>I’ve confirmed I’m speaking to the member themselves.</span>
          </label>

          {action.error ? <ErrorNote error={new Error(staffMessage(action.error))} /> : null}

          <Button type="submit" variant="primary" disabled={touched && !ready} icon={<LogOut className="size-4" />} className="self-start">
            Sign out everywhere
          </Button>
        </form>
      </Tile>

      <div className="flex flex-col gap-4">
        <AnimatePresence mode="popLayout" initial={false}>
          {result ? (
            <motion.div
              key="result"
              initial={calm ? false : { opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={calm ? undefined : { opacity: 0, scale: 0.97 }}
            >
              <Tile tone="mint">
                <div role="status" className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
                  <div>
                    <p className="text-[15px] font-semibold leading-snug">{result}</p>
                    <p className="mt-1.5 text-[12.5px] opacity-75">They can sign in again with a code sent to their email.</p>
                  </div>
                </div>
              </Tile>
            </motion.div>
          ) : null}
        </AnimatePresence>
        <Tile>
          <TileHead title="How it works" right={<ShieldCheck className="size-5 text-fg-faint" />} />
          <ul className="flex flex-col gap-2.5 text-[13px] text-fg-soft">
            <li>Every session on every device ends at once.</li>
            <li>You’ll see the same answer whether or not an account uses that number or email, so nobody can be looked up here.</li>
            <li>It needs a recent sign-in. If asked, sign out and sign in again.</li>
            <li>The reason is logged with your account; the number or email isn’t.</li>
          </ul>
        </Tile>
      </div>

      <Sheet
        side="center"
        open={asking}
        onOpenChange={(o) => !o && !action.isPending && setAsking(false)}
        title="Sign out everywhere?"
        description="If an account uses this, it is signed out on every device right away."
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setAsking(false)} disabled={action.isPending}>
              Not yet
            </Button>
            <Button size="sm" variant="danger" busy={action.isPending} onClick={confirm}>
              Sign out everywhere
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-fg-soft">
          Reason: <span className="font-semibold text-fg">{reason ? SIGN_OUT_REASONS[reason] : '—'}</span>
        </p>
      </Sheet>
    </div>
  );
}
