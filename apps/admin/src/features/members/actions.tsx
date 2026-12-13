'use client';

import {
  ADMIN_RESTORE_REASONS,
  ADMIN_SUSPEND_NOTE_MAX,
  ADMIN_SUSPEND_REASONS,
  type AdminMemberDetail,
  type AdminRestoreReason,
  type AdminSuspendReason,
  type AdminSuspensionResult,
} from '@alarina/shared';
import { Ban, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/controls';
import { ConfirmSheet } from '@/components/ui/confirm';
import { cn } from '@/lib/cn';
import { useApiRequest } from '@/lib/query';
import { useStaff } from '@/lib/session';
import { ChoiceChips } from './bits';
import { actionFor, reasonLabel, sessionsEnded } from './logic';

type Vars =
  | { id: string; kind: 'suspend'; body: { reasonCode: AdminSuspendReason; note?: string } }
  | { id: string; kind: 'restore'; body: { reasonCode: AdminRestoreReason } };

function useSuspension() {
  return useApiRequest<Vars, AdminSuspensionResult>(
    (v) => ({ method: 'POST', path: `/admin/users/${encodeURIComponent(v.id)}/${v.kind}`, body: v.body }),
    ['/admin/users'],
  );
}

const MISSING_REASON = new Error('Choose a reason first.');

/**
 * Suspend or restore, offered only when the role allows it (the API checks again). Both ask first,
 * name the effect, and need a recent sign-in (REAUTH_REQUIRED shows "Sign in again").
 */
export function MemberAction({ member, size = 'md' }: { member: AdminMemberDetail; size?: 'sm' | 'md' }) {
  const { me, roles } = useStaff();
  const state = actionFor(member, { id: me.id, roles });
  const name = member.firstName ?? 'this person';

  if (state.kind === 'none') {
    return state.why ? <span className="text-[12.5px] text-fg-faint">{state.why}</span> : null;
  }
  return state.kind === 'suspend' ? <Suspend id={member.id} name={name} size={size} /> : <Restore id={member.id} name={name} size={size} />;
}

function Suspend({ id, name, size }: { id: string; name: string; size: 'sm' | 'md' }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<AdminSuspendReason | null>(null);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const run = useSuspension();
  const remaining = ADMIN_SUSPEND_NOTE_MAX - note.length;

  const openSheet = () => {
    run.reset();
    setReason(null);
    setNote('');
    setTried(false);
    setOpen(true);
  };

  return (
    <>
      <Button variant="danger" size={size} icon={<Ban className="size-4" />} onClick={openSheet}>
        Suspend
      </Button>
      <ConfirmSheet
        open={open}
        onOpenChange={setOpen}
        title={`Suspend ${name}?`}
        effect="They’re signed out everywhere at once and hidden from everyone. Open introductions close and their chats become unavailable. They can appeal."
        confirmLabel="Suspend account"
        tone="danger"
        busy={run.isPending}
        error={tried && !reason ? MISSING_REASON : run.error}
        onConfirm={() => {
          setTried(true);
          if (!reason) return;
          const trimmed = note.trim();
          run.mutate(
            { id, kind: 'suspend', body: { reasonCode: reason, ...(trimmed ? { note: trimmed } : {}) } },
            {
              onSuccess: (r) => {
                toast.success(`Suspended. ${sessionsEnded(r.sessionsRevoked)}`);
                setOpen(false);
              },
            },
          );
        }}
      >
        <div className="flex flex-col gap-2">
          <span className="text-[12.5px] font-semibold text-fg-soft">Reason</span>
          <ChoiceChips
            label="Reason"
            value={reason}
            onChange={setReason}
            options={ADMIN_SUSPEND_REASONS.map((r) => ({ value: r, label: reasonLabel(r) }))}
          />
        </div>
        <label className="mt-1 flex flex-col gap-1.5">
          <span className="text-[12.5px] font-semibold text-fg-soft">Internal note (optional)</span>
          <textarea
            value={note}
            maxLength={ADMIN_SUSPEND_NOTE_MAX}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="Kept encrypted for the safety team. Never shown back, never in the audit log."
            className="glass w-full resize-y rounded-ctl px-4 py-3 text-[13.5px] text-fg placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <span className={cn('self-end text-[11.5px]', remaining < 50 ? 'text-warn' : 'text-fg-faint')}>{remaining} left</span>
        </label>
      </ConfirmSheet>
    </>
  );
}

function Restore({ id, name, size }: { id: string; name: string; size: 'sm' | 'md' }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<AdminRestoreReason>('APPEAL_UPHELD');
  const run = useSuspension();

  return (
    <>
      <Button
        variant="primary"
        size={size}
        icon={<RotateCcw className="size-4" />}
        onClick={() => {
          run.reset();
          setReason('APPEAL_UPHELD');
          setOpen(true);
        }}
      >
        Restore
      </Button>
      <ConfirmSheet
        open={open}
        onOpenChange={setOpen}
        title={`Restore ${name}?`}
        effect="They can sign in again. Introductions and chats that closed stay closed, and a removal from matching stays in place."
        confirmLabel="Restore account"
        busy={run.isPending}
        error={run.error}
        onConfirm={() =>
          run.mutate(
            { id, kind: 'restore', body: { reasonCode: reason } },
            {
              onSuccess: () => {
                toast.success('Restored. They can sign in again.');
                setOpen(false);
              },
            },
          )
        }
      >
        <div className="flex flex-col gap-2">
          <span className="text-[12.5px] font-semibold text-fg-soft">Reason</span>
          <ChoiceChips
            label="Reason"
            value={reason}
            onChange={setReason}
            options={ADMIN_RESTORE_REASONS.map((r) => ({ value: r, label: reasonLabel(r) }))}
          />
        </div>
      </ConfirmSheet>
    </>
  );
}
