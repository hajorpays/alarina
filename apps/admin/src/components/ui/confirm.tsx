'use client';

import { LogIn } from 'lucide-react';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Button } from './controls';
import { ErrorNote } from './data';
import { Sheet } from './sheet';

/** True when the API wants a fresh sign-in before a sensitive staff action (ADR 0020 step-up). */
export function needsReauth(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'REAUTH_REQUIRED';
}

/**
 * Shows why an action didn't go through. A step-up refusal offers a way to sign in again;
 * anything else shows the API's own message (e.g. "You cannot remove your own super-admin role.").
 */
export function ActionError({ error }: { error: unknown }) {
  const { signOut } = useSession();
  if (!error) return null;
  if (needsReauth(error)) {
    return (
      <div role="alert" className="flex flex-col gap-3 rounded-ctl bg-warn/12 p-3 text-[13px] text-warn">
        <span>For your security, sign out and sign in again, then try once more.</span>
        <Button size="sm" variant="glass" icon={<LogIn className="size-4" />} onClick={() => void signOut()} className="self-start">
          Sign in again
        </Button>
      </div>
    );
  }
  return <ErrorNote error={error} />;
}

/**
 * The "ask first" dialog for every state-changing staff action: names the effect in plain words,
 * shows the API's refusal in place, and keeps the person's choice explicit.
 */
export function ConfirmSheet({
  open,
  onOpenChange,
  title,
  effect,
  confirmLabel,
  tone = 'primary',
  busy,
  error,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: ReactNode;
  /** What will happen, in plain words. */
  effect: ReactNode;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  busy?: boolean;
  error?: unknown;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      side="center"
      title={title}
      description={effect}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant={tone} busy={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {children}
        <ActionError error={error} />
      </div>
    </Sheet>
  );
}
