'use client';

import { EyeOff, KeyRound, Lock } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { MIN_CELL_SIZE } from '@alarina/shared';
import { CountUp, ErrorNote, Skeleton } from '@/components/ui/data';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { useStaff } from '@/lib/session';
import { errorKind, type ValueState } from './logic';

/** Diagonal hatch for hidden (suppressed) values, as in the kit's Heatmap. */
export const HATCH = 'bg-[repeating-linear-gradient(45deg,rgb(127_127_127/0.28)_0_3px,transparent_3px_6px)]';

/** A suppressed value: hatched, never a zero. */
export function Hidden({ className }: { className?: string }) {
  return (
    <span
      title={`Hidden: fewer than ${MIN_CELL_SIZE}, or hidden to protect another small number`}
      className={cn('inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[11.5px] font-semibold opacity-80', HATCH, className)}
    >
      <EyeOff className="size-3" />
      hidden
    </span>
  );
}

/** One figure as it should read: a number, hidden, "—", or "not measured yet". */
export function Value({
  state,
  value,
  className,
  format,
}: {
  state: ValueState;
  value: number | null;
  className?: string;
  format?: (n: number) => string;
}) {
  if (state === 'hidden') return <Hidden />;
  if (state === 'not-tracked') return <span className="text-[12.5px] font-medium opacity-70">not measured yet</span>;
  if (state === 'missing' || value == null) return <span className={className}>—</span>;
  return <CountUp value={value} format={format} className={className} />;
}

/** The suppression rule, said once at the foot of a view. */
export function Footnote({ always }: { /** Exports hide small counts for everyone, super admins included. */ always?: boolean }) {
  const { has } = useStaff();
  if (!always && has('SUPER_ADMIN')) return null;
  return (
    <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-fg-faint">
      <EyeOff className="mt-0.5 size-3.5 shrink-0" />
      <span>
        Counts under {MIN_CELL_SIZE} are hidden{always ? ' in files' : ''}.
      </span>
    </p>
  );
}

/** A calm note when part of the view belongs to another role. */
export function RoleNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-[13px] text-fg-soft">
      <Lock className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** A failed call, explained: sign in again, not part of the role, or try again. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const kind = errorKind(error);
  if (kind === 'reauth') {
    return (
      <p className="flex items-start gap-2 text-[13px] text-fg-soft">
        <KeyRound className="mt-0.5 size-4 shrink-0 text-warn" />
        For this, please sign out and sign in again.
      </p>
    );
  }
  if (kind === 'forbidden') return <RoleNote>This one belongs to another role.</RoleNote>;
  return <ErrorNote error={error} onRetry={onRetry} />;
}

export function SkeletonTile({ className, tall }: { className?: string; tall?: boolean }) {
  return (
    <div data-stagger className={cn('glass rounded-tile p-5', className)}>
      <Skeleton className="h-4 w-28" />
      <Skeleton className={cn('mt-5 w-24', tall ? 'h-16' : 'h-11')} />
      <Skeleton className="mt-5 h-3 w-40" />
      {tall && <Skeleton className="mt-6 h-40 w-full" />}
    </div>
  );
}

/**
 * A horizontal bar that grows from the left. `share` is 0–1. A hidden value fills the track with
 * hatching instead of a bar. An optional band marks a hypothesis range on the same scale.
 */
export function Bar({
  share,
  color = 'var(--accent)',
  hidden,
  band,
  delay = 0,
  height = 10,
  label,
}: {
  share: number;
  color?: string;
  hidden?: boolean;
  band?: { min: number; max?: number };
  delay?: number;
  height?: number;
  label?: string;
}) {
  const calm = useCalm();
  const w = `${Math.max(0, Math.min(1, share)) * 100}%`;
  return (
    <div
      role="img"
      aria-label={label}
      className={cn('relative w-full overflow-hidden rounded-full bg-[rgb(127_127_127/0.18)]', hidden && HATCH)}
      style={{ height }}
    >
      {band && (
        <span
          aria-hidden
          className="absolute inset-y-0 border-x-2 border-dashed border-fg/45 bg-fg/10"
          style={{ left: `${band.min * 100}%`, width: `${((band.max ?? 1) - band.min) * 100}%` }}
        />
      )}
      {!hidden && (
        <motion.span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ background: color }}
          initial={{ width: calm ? w : 0 }}
          animate={{ width: w }}
          transition={calm ? { duration: 0 } : { duration: 1, ease: [0.2, 0.8, 0.2, 1], delay }}
        />
      )}
    </div>
  );
}

/** A small legend dot and label. */
export function Dot({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-[12.5px] text-fg-soft">
      <span className="size-2.5 rounded-full" style={{ background: color }} />
      {children}
    </span>
  );
}
