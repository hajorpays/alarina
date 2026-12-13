'use client';

import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';

/** A number that counts up to its value. `null` shows an em dash (missing, not zero). */
export function CountUp({ value, format, className }: { value: number | null | undefined; format?: (n: number) => string; className?: string }) {
  const calm = useCalm();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => (format ? format(Math.round(v)) : Math.round(v).toLocaleString('en-NG')));
  useEffect(() => {
    if (value == null) return;
    if (calm) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration: 1.1, ease: [0.2, 0.8, 0.2, 1] });
    return () => c.stop();
  }, [value, calm, mv]);
  if (value == null) return <span className={className}>—</span>;
  return <motion.span className={cn('tabular-nums', className)}>{text}</motion.span>;
}

/** A progress ring / dial. `value` 0–1. Draws itself in. */
export function Ring({
  value,
  size = 120,
  stroke = 10,
  label,
  sub,
  color = 'var(--accent)',
}: {
  value: number;
  size?: number;
  stroke?: number;
  label?: ReactNode;
  sub?: ReactNode;
  color?: string;
}) {
  const calm = useCalm();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(127 127 127 / 0.22)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={calm ? { duration: 0 } : { duration: 1.2, ease: [0.2, 0.8, 0.2, 1] }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          {label && <div className="text-[22px] font-bold leading-none tracking-tight">{label}</div>}
          {sub && <div className="mt-1 text-[11px] opacity-70">{sub}</div>}
        </div>
      </div>
    </div>
  );
}

/** A big figure with a caption, for tiles. */
export function Stat({ label, value, hint, format }: { label: ReactNode; value: number | null | undefined; hint?: ReactNode; format?: (n: number) => string }) {
  return (
    <div>
      <div className="text-[12.5px] font-medium opacity-75">{label}</div>
      <CountUp value={value} format={format} className="mt-1 block font-display text-[34px] font-bold leading-none tracking-tight" />
      {hint && <div className="mt-1.5 text-[12px] opacity-70">{hint}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-ctl bg-[rgb(127_127_127/0.18)]', className)} />;
}

/** Encouraging empty state (never "Nothing here"). */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <Sparkles className="size-6 text-accent" />
      <p className="text-[15px] font-semibold">{title}</p>
      {children && <p className="max-w-sm text-[13px] text-fg-soft">{children}</p>}
    </div>
  );
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  return (
    <div role="alert" className="flex items-center gap-3 rounded-ctl bg-bad/12 p-3 text-[13px] text-bad">
      <AlertTriangle className="size-4 shrink-0" />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button onClick={onRetry} className="font-semibold underline underline-offset-4">
          Try again
        </button>
      )}
    </div>
  );
}

/** Relative time that refreshes every minute ("3 min ago"). */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
