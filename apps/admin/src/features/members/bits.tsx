'use client';

import { Check, Copy, ScrollText } from 'lucide-react';
import { motion } from 'motion/react';
import { useId, useState, type ReactNode } from 'react';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { shortId } from '@/lib/format';

/** The quiet reminder that a look at someone is itself on the record. */
export function AuditNote({ children = 'This look is recorded in the audit log.', className }: { children?: ReactNode; className?: string }) {
  return (
    <p className={cn('inline-flex items-center gap-1.5 text-[12px] text-fg-faint', className)}>
      <ScrollText className="size-3.5 shrink-0" />
      {children}
    </p>
  );
}

/** A row of choice pills with a sliding highlight (reason pickers). */
export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  label: string;
}) {
  const id = useId();
  const calm = useCalm();
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative inline-flex h-8 items-center rounded-pill px-3 text-[12.5px] font-semibold transition-colors',
              on ? 'text-accent-fg' : 'glass text-fg-soft hover:text-fg',
            )}
          >
            {on && (
              <motion.span
                layoutId={calm ? undefined : `choice-${id}`}
                className="absolute inset-0 rounded-pill bg-accent"
                transition={{ type: 'spring', stiffness: 500, damping: 36 }}
              />
            )}
            <span className="relative z-10">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A short member id in mono with a copy button (staff paste it into tickets). */
export function CopyId({ id, className }: { id: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title="Copy the full member ID"
      onClick={(e) => {
        e.stopPropagation();
        void navigator.clipboard?.writeText(id).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        });
      }}
      className={cn('inline-flex items-center gap-1.5 rounded-pill font-mono text-[12px] text-fg-soft transition hover:text-fg', className)}
    >
      {shortId(id)}
      {copied ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5 opacity-60" />}
    </button>
  );
}

/** A label / value line inside a tile. */
export function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
      <span className="text-fg-soft">{label}</span>
      <span className="min-w-0 text-right font-semibold">{children}</span>
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-wider text-fg-faint">{children}</div>;
}
