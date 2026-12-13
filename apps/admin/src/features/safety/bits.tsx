'use client';

import { REPORT_CATEGORIES, type ReportCategory } from '@alarina/shared';
import { motion } from 'motion/react';
import { useId, type ReactNode } from 'react';
import { Button, Chip } from '@/components/ui/controls';
import { Sheet } from '@/components/ui/sheet';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import type { Urgency } from './logic';

const CATEGORY_TONE: Record<ReportCategory, 'bad' | 'warn' | 'neutral'> = {
  UNDERAGE: 'bad',
  SAFETY_CONCERN: 'bad',
  HOOKUP_OR_PAID: 'warn',
  INAPPROPRIATE_CONTENT: 'warn',
  HARASSMENT: 'warn',
  SCAM_OR_FRAUD: 'warn',
  FAKE_PROFILE: 'neutral',
  OTHER: 'neutral',
};

export function CategoryChip({ category }: { category: ReportCategory }) {
  return <Chip tone={CATEGORY_TONE[category] ?? 'neutral'}>{REPORT_CATEGORIES[category] ?? category}</Chip>;
}

export const URGENCY_TEXT: Record<Urgency, string> = { fresh: 'text-ok', aging: 'text-warn', overdue: 'text-bad' };
const URGENCY_BAR: Record<Urgency, string> = { fresh: 'bg-ok/70', aging: 'bg-warn/80', overdue: 'bg-bad/85' };

/** The thin age stripe down a queue row's left edge; overdue rows breathe gently. */
export function UrgencyStripe({ level }: { level: Urgency }) {
  const calm = useCalm();
  return (
    <motion.span
      aria-hidden
      className={cn('absolute inset-y-3 left-0 w-1 rounded-r-full', URGENCY_BAR[level])}
      animate={level === 'overdue' && !calm ? { opacity: [1, 0.45, 1] } : { opacity: 1 }}
      transition={level === 'overdue' && !calm ? { duration: 2.4, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
    />
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 mt-5 flex items-center justify-between gap-3 first:mt-0">
      <h4 className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-fg-faint">{children}</h4>
      {right}
    </div>
  );
}

/** A radio list where each choice explains what it does. */
export function ChoiceList<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; title: ReactNode; hint?: ReactNode; tone?: 'bad' | 'warn' }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-2">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <label
            key={o.value}
            className={cn(
              'glass flex cursor-pointer items-start gap-3 rounded-card p-3.5 transition-[box-shadow,background] hover:bg-[var(--glass-hover)]',
              on && 'ring-2 ring-accent',
            )}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={on}
              onChange={() => onChange(o.value)}
              className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
            />
            <span className="min-w-0">
              <span className={cn('block text-[14px] font-semibold', o.tone === 'bad' && 'text-bad', o.tone === 'warn' && 'text-warn')}>
                {o.title}
              </span>
              {o.hint && <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-soft">{o.hint}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** Small pill choices (reason codes). */
export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'h-8 rounded-pill px-3 text-[12.5px] font-semibold transition',
              on ? 'bg-accent text-accent-fg' : 'glass text-fg-soft hover:text-fg',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Asks before an action that changes someone's account, and names the effect. */
export function Confirm({
  open,
  onOpenChange,
  title,
  effect,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: ReactNode;
  effect: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  return (
    <Sheet
      side="center"
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={effect}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Go back
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children ?? <p className="text-[13px] text-fg-soft">This is recorded in the audit log.</p>}
    </Sheet>
  );
}
