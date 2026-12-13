'use client';

import type { ReviewDecision, ReviewDecisionReason, VerificationCase } from '@alarina/shared';
import { Check, ChevronDown, ChevronUp, Copy, ShieldCheck, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button, Chip } from '@/components/ui/controls';
import { Sheet } from '@/components/ui/sheet';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { dayTime, shortId } from '@/lib/format';
import {
  boolLabel,
  DECISION_EFFECT,
  decisionLabel,
  PROVIDER_LABEL,
  reasonLong,
  reasonShort,
  STATUS_LABEL,
} from './copy';
import { decisionOf, formatWait, reasonsFor, shortcutFor, suggestedReason, waitingSince } from './logic';

export interface CaseSheetProps {
  /** The case on show, or null when closed. */
  current: VerificationCase | null;
  /** Position in the visible list, for "3 of 12". */
  index: number;
  total: number;
  now: number;
  /** Decided cases are shown read-only. */
  readOnly: boolean;
  busy: boolean;
  onClose: () => void;
  onMove: (delta: 1 | -1) => void;
  onJump: (id: string) => void;
  /** Ids of cases in the visible list, so "same ID as" links can jump. */
  knownIds: ReadonlySet<string>;
  onDecide: (c: VerificationCase, reason: ReviewDecisionReason) => void;
}

export function CaseSheet(props: CaseSheetProps) {
  const { current, index, total, now, readOnly, busy, onClose, onMove, onJump, knownIds, onDecide } = props;
  const calm = useCalm();
  // The chosen reason belongs to one case; moving on clears it without an effect.
  const [choice, setChoice] = useState<{ caseId: string; reason: ReviewDecisionReason } | null>(null);
  const [confirming, setConfirming] = useState<{ c: VerificationCase; reason: ReviewDecisionReason } | null>(null);
  const selected = current && choice?.caseId === current.id ? choice.reason : null;

  const submit = () => {
    if (!current || !selected || busy || readOnly) return;
    if (decisionOf(selected) === 'REJECTED') setConfirming({ c: current, reason: selected });
    else onDecide(current, selected);
  };

  // Keyboard: A/F pick the suggested reason, Enter decides, J/K move. Paused while the
  // confirmation dialog is open.
  const open = current !== null;
  useEffect(() => {
    if (!current || confirming) return;
    const pick = (d: ReviewDecision) => {
      if (!readOnly) setChoice({ caseId: current.id, reason: suggestedReason(current.reason, d) });
    };
    const onKey = (e: KeyboardEvent) => {
      const action = shortcutFor(e);
      if (!action) return;
      e.preventDefault();
      if (action === 'approve') pick('APPROVED');
      else if (action === 'fail') pick('REJECTED');
      else if (action === 'next') onMove(1);
      else if (action === 'prev') onMove(-1);
      else if (selected && !busy && !readOnly) {
        if (decisionOf(selected) === 'REJECTED') setConfirming({ c: current, reason: selected });
        else onDecide(current, selected);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, confirming, readOnly, selected, busy, onMove, onDecide]);

  const decision = selected ? decisionOf(selected) : null;

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(v) => !v && onClose()}
        title={readOnly ? 'Decided case' : 'Review case'}
        description={total > 0 ? `${index + 1} of ${total}` : undefined}
        footer={
          current && (
            <div className="flex w-full flex-wrap items-center gap-2">
              <Button size="sm" variant="ghost" icon={<ChevronUp className="size-4" />} onClick={() => onMove(-1)} disabled={index <= 0}>
                Previous
              </Button>
              <Button size="sm" variant="ghost" icon={<ChevronDown className="size-4" />} onClick={() => onMove(1)} disabled={index >= total - 1}>
                Next
              </Button>
              <div className="flex-1" />
              {!readOnly && (
                <Button
                  variant={decision === 'REJECTED' ? 'danger' : 'primary'}
                  busy={busy}
                  disabled={!selected}
                  onClick={submit}
                  icon={decision === 'REJECTED' ? <X className="size-4" /> : <Check className="size-4" />}
                >
                  {decision === 'REJECTED' ? 'Fail…' : decision === 'APPROVED' ? 'Approve' : 'Choose a reason'}
                </Button>
              )}
            </div>
          )
        }
      >
        {current && (
          <div className="flex flex-col gap-5">
            <motion.div
              layoutId={calm ? undefined : `vcase-${current.id}`}
              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
              className="tile-solid rounded-card bg-tile-sand p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[12px] font-semibold opacity-70">{PROVIDER_LABEL[current.provider]}</div>
                  <div className="mt-0.5 font-display text-[22px] font-bold leading-tight tracking-tight">{reasonShort(current.reason)}</div>
                </div>
                <span className="rounded-pill bg-tile-fg/10 px-2.5 py-1 text-[12px] font-semibold tabular-nums">
                  {readOnly ? STATUS_LABEL[current.status] : `waited ${formatWait(now - waitingSince(current))}`}
                </span>
              </div>
              <p className="mt-2 text-[13px] opacity-80">{reasonLong(current.reason)}</p>
            </motion.div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
              <Detail label="Member reference" wide>
                <span className="break-all font-mono text-[12.5px]">{current.userId}</span>
              </Detail>
              <Detail label="Case">
                <span className="font-mono text-[12.5px]">{shortId(current.id)}</span>
              </Detail>
              <Detail label="Status">{STATUS_LABEL[current.status]}</Detail>
              <Detail label="Provider reference">
                {current.providerRef ? (
                  <span className="inline-flex items-center gap-2">
                    <Chip tone="ok">On file</Chip>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent hover:underline"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(current.providerRef)
                          .then(() => toast.success('Reference copied for the provider portal'))
                          .catch(() => toast.error('Couldn’t copy. Try again.'));
                      }}
                    >
                      <Copy className="size-3.5" />
                      Copy
                    </button>
                  </span>
                ) : (
                  '—'
                )}
              </Detail>
              <Detail label="Result code">
                <span className="font-mono text-[12.5px]">{current.resultCode ?? '—'}</span>
              </Detail>
              <Detail label="Date of birth matches">{boolLabel(current.dobMatches)}</Detail>
              <Detail label="Selfie matched">{boolLabel(current.selfieVerified)}</Detail>
              <Detail label="Started">{dayTime(current.startedAt)}</Detail>
              <Detail label="Result received">{dayTime(current.completedAt)}</Detail>
              {current.duplicateOf.length > 0 && (
                <Detail label="Same ID as case" wide>
                  <span className="flex flex-wrap gap-1.5">
                    {current.duplicateOf.map((id) =>
                      knownIds.has(id) ? (
                        <button key={id} type="button" onClick={() => onJump(id)} className="font-mono text-[12.5px] font-semibold text-accent hover:underline">
                          {shortId(id)}
                        </button>
                      ) : (
                        <span key={id} className="font-mono text-[12.5px]">
                          {shortId(id)}
                        </span>
                      ),
                    )}
                  </span>
                </Detail>
              )}
              {readOnly && (
                <>
                  <Detail label="Decision">
                    {current.decision ? <Chip tone={current.decision === 'APPROVED' ? 'ok' : 'bad'}>{current.decision === 'APPROVED' ? 'Approved' : 'Failed'}</Chip> : '—'}
                  </Detail>
                  <Detail label="Decided">{dayTime(current.reviewedAt)}</Detail>
                  <Detail label="Reason" wide>
                    {current.decisionReason ? decisionLabel(current.decisionReason) : '—'}
                  </Detail>
                </>
              )}
            </dl>

            <div className="flex gap-3 rounded-card border border-edge p-3.5 text-[12.5px] text-fg-soft">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
              <p>
                Evidence stays in the provider’s portal. A verified ID confirms who someone is, not their character or that they’re safe.
              </p>
            </div>

            {!readOnly && (
              <div className="flex flex-col gap-4">
                <ReasonGroup
                  title="Approve"
                  hotkey="A"
                  decision="APPROVED"
                  selected={selected}
                  onPick={(reason) => setChoice({ caseId: current.id, reason })}
                />
                <ReasonGroup
                  title="Fail"
                  hotkey="F"
                  decision="REJECTED"
                  selected={selected}
                  onPick={(reason) => setChoice({ caseId: current.id, reason })}
                />
                {decision && (
                  <motion.p
                    key={decision}
                    initial={calm ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={cn('rounded-card p-3.5 text-[13px]', decision === 'APPROVED' ? 'bg-ok/12' : 'bg-bad/12')}
                  >
                    <span className="font-semibold">For the member: </span>
                    {DECISION_EFFECT[decision]}
                  </motion.p>
                )}
              </div>
            )}

            <ShortcutLegend readOnly={readOnly} />
          </div>
        )}
      </Sheet>

      <Sheet
        side="center"
        open={confirming !== null}
        onOpenChange={(v) => !v && setConfirming(null)}
        title="Fail this check?"
        description={confirming ? decisionLabel(confirming.reason) : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(null)}>
              Keep reviewing
            </Button>
            <Button
              variant="danger"
              busy={busy}
              onClick={() => {
                if (!confirming) return;
                onDecide(confirming.c, confirming.reason);
                setConfirming(null);
              }}
            >
              Fail check
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-fg-soft">{DECISION_EFFECT.REJECTED}</p>
        <p className="mt-3 text-[12.5px] text-fg-faint">This can’t be undone here. The member never sees the reason you chose.</p>
      </Sheet>
    </>
  );
}

function Detail({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cn('min-w-0', wide && 'col-span-2')}>
      <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-fg-faint">{label}</dt>
      <dd className="mt-1">{children}</dd>
    </div>
  );
}

function ReasonGroup({
  title,
  hotkey,
  decision,
  selected,
  onPick,
}: {
  title: string;
  hotkey: string;
  decision: ReviewDecision;
  selected: ReviewDecisionReason | null;
  onPick: (r: ReviewDecisionReason) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 flex items-center gap-2 text-[12.5px] font-semibold text-fg-soft">
        {title}
        <Kbd>{hotkey}</Kbd>
      </legend>
      <div role="radiogroup" aria-label={title} className="flex flex-col gap-1.5">
        {reasonsFor(decision).map((r) => {
          const on = selected === r;
          return (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(r)}
              className={cn(
                'flex items-center gap-3 rounded-ctl px-3.5 py-2.5 text-left text-[13.5px] transition-colors',
                on ? (decision === 'APPROVED' ? 'bg-ok/18 text-fg ring-1 ring-ok' : 'bg-bad/15 text-fg ring-1 ring-bad') : 'bg-[var(--glass)] text-fg-soft hover:bg-[var(--glass-hover)] hover:text-fg',
              )}
            >
              <span className={cn('grid size-4 shrink-0 place-items-center rounded-full border', on ? 'border-current' : 'border-edge')}>
                {on && <span className="size-2 rounded-full bg-current" />}
              </span>
              {decisionLabel(r)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-grid h-5 min-w-5 place-items-center rounded-[6px] border border-edge bg-[var(--glass)] px-1 font-mono text-[10.5px] font-semibold text-fg-soft">{children}</kbd>;
}

function ShortcutLegend({ readOnly }: { readOnly: boolean }) {
  const items: [string, string][] = readOnly
    ? [
        ['J', 'next'],
        ['K', 'previous'],
        ['Esc', 'close'],
      ]
    : [
        ['A', 'approve'],
        ['F', 'fail'],
        ['↵', 'decide'],
        ['J', 'next'],
        ['K', 'previous'],
        ['Esc', 'close'],
      ];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-fg-faint" aria-label="Keyboard shortcuts">
      {items.map(([k, label]) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <Kbd>{k}</Kbd>
          {label}
        </span>
      ))}
    </div>
  );
}
