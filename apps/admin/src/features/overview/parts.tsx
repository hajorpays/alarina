'use client';

import { Dialog } from 'radix-ui';
import { ArrowUpRight, Clock3, KeyRound, Lock, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Tile, type TileTone } from '@/components/ui/tile';
import { ErrorNote, Skeleton, useNow } from '@/components/ui/data';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { errorKind, lagosParts } from './logic';

/** A failed tile call, explained: sign in again, not part of the role, or try again. */
export function TileError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const kind = errorKind(error);
  if (kind === 'reauth') {
    return (
      <p className="flex items-start gap-2 text-[13px] text-fg-soft">
        <KeyRound className="mt-0.5 size-4 shrink-0 text-warn" />
        For this, please sign out and sign in again.
      </p>
    );
  }
  if (kind === 'forbidden') {
    return (
      <p className="flex items-start gap-2 text-[13px] text-fg-soft">
        <Lock className="mt-0.5 size-4 shrink-0" />
        This one belongs to another role.
      </p>
    );
  }
  return <ErrorNote error={error} onRetry={onRetry} />;
}

/** A tile-shaped placeholder while figures load. */
export function SkeletonTile({ className, tall }: { className?: string; tall?: boolean }) {
  return (
    <div data-stagger className={cn('glass rounded-tile p-5', className)}>
      <Skeleton className="h-4 w-28" />
      <Skeleton className={cn('mt-5 w-24', tall ? 'h-16' : 'h-11')} />
      <Skeleton className="mt-5 h-3 w-40" />
      {tall && <Skeleton className="mt-6 h-32 w-full" />}
    </div>
  );
}

/** A whole tile that opens a section. Without `href` (wrong role) it is a plain tile. */
export function LinkTile({
  href,
  tone,
  className,
  label,
  children,
}: {
  href: string | null;
  tone: TileTone;
  className?: string;
  label: string;
  children: ReactNode;
}) {
  if (!href) {
    return (
      <Tile tone={tone} className={cn('h-full', className)}>
        {children}
      </Tile>
    );
  }
  return (
    <Link href={href} aria-label={label} className="group block h-full rounded-tile focus-visible:outline-offset-4">
      <Tile tone={tone} interactive className={cn('h-full', className)}>
        {children}
        <ArrowUpRight className="absolute right-4 top-4 size-[18px] opacity-55 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
      </Tile>
    </Link>
  );
}

/**
 * A tile that lifts on hover and, when clicked, morphs into a centred detail panel (shared
 * layoutId). While open, an invisible copy keeps the tile's place in the grid. Calm motion fades.
 */
export function MorphTile({
  id,
  tone = 'glass',
  className,
  title,
  description,
  panel,
  footer,
  children,
}: {
  id: string;
  tone?: TileTone;
  className?: string;
  title: string;
  description?: string;
  panel: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const calm = useCalm();
  return (
    <div className="h-full">
      {open ? (
        <div aria-hidden className={cn('invisible h-full rounded-tile p-5', className)}>
          {children}
        </div>
      ) : (
        <Tile
          tone={tone}
          interactive
          layoutId={`morph-${id}`}
          role="button"
          tabIndex={0}
          aria-haspopup="dialog"
          aria-label={`${title}: open details`}
          onClick={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setOpen(true);
            }
          }}
          className={cn('h-full', className)}
        >
          {children}
        </Tile>
      )}
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <AnimatePresence>
          {open && (
            <Dialog.Portal forceMount>
              <Dialog.Overlay asChild forceMount>
                <motion.div
                  className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[3px]"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                />
              </Dialog.Overlay>
              <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-3">
                <Dialog.Content asChild forceMount>
                  <motion.div
                    layoutId={calm ? undefined : `morph-${id}`}
                    initial={calm ? { opacity: 0 } : undefined}
                    animate={calm ? { opacity: 1 } : undefined}
                    exit={calm ? { opacity: 0 } : undefined}
                    transition={{ type: 'spring', stiffness: 300, damping: 32 }}
                    className="glass-strong pointer-events-auto flex max-h-[88dvh] w-[min(760px,100%)] flex-col overflow-hidden rounded-tile text-fg"
                  >
                    <div className="flex items-start justify-between gap-4 p-6 pb-3">
                      <div>
                        <Dialog.Title className="font-display text-[22px] font-bold tracking-tight">{title}</Dialog.Title>
                        <Dialog.Description className={description ? 'mt-1 text-[13px] text-fg-soft' : 'sr-only'}>
                          {description ?? 'Details'}
                        </Dialog.Description>
                      </div>
                      <Dialog.Close className="glass grid size-9 place-items-center rounded-full text-fg-soft hover:text-fg" aria-label="Close">
                        <X className="size-4" />
                      </Dialog.Close>
                    </div>
                    <motion.div
                      initial={calm ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: calm ? 0 : 0.12, duration: 0.35 }}
                      className="min-h-0 flex-1 overflow-y-auto px-6 pb-6"
                    >
                      {panel}
                    </motion.div>
                    {footer && <div className="flex justify-end gap-2 border-t border-edge p-4">{footer}</div>}
                  </motion.div>
                </Dialog.Content>
              </div>
            </Dialog.Portal>
          )}
        </AnimatePresence>
      </Dialog.Root>
    </div>
  );
}

/** Live Lagos clock for the page header, with a quiet "live" pulse. */
export function LagosClock() {
  const now = useNow(5_000);
  const calm = useCalm();
  const { time, date } = lagosParts(new Date(now));
  const [hh, mm] = time.split(':');
  return (
    <div className="glass flex items-center gap-3 rounded-pill py-2 pl-3 pr-4" aria-label={`Lagos time ${time}, ${date}`}>
      <Clock3 className="size-[18px] text-fg-soft" />
      <div className="leading-tight">
        <div className="font-display text-[20px] font-bold tabular-nums tracking-tight">
          {hh}
          <motion.span
            animate={calm ? undefined : { opacity: [1, 0.25, 1] }}
            transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
            className="mx-px inline-block"
          >
            :
          </motion.span>
          {mm}
        </div>
        <div className="text-[11.5px] text-fg-faint">{date} · Lagos</div>
      </div>
      <span className="relative ml-1 flex size-2.5" title="Live: figures refresh every few minutes">
        {!calm && <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" />}
        <span className="relative inline-flex size-2.5 rounded-full bg-ok" />
      </span>
    </div>
  );
}

/** A thin labelled meter (share of a whole), for figures inside tiles. */
export function Meter({ label, value, of, color = 'var(--accent)' }: { label: string; value: number | null; of: number | null; color?: string }) {
  const calm = useCalm();
  const share = value != null && of ? Math.max(0, Math.min(1, value / of)) : 0;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-[12.5px]">
        <span className="opacity-75">{label}</span>
        <span className="font-semibold tabular-nums">{value == null ? '—' : value.toLocaleString('en-NG')}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[rgb(127_127_127/0.22)]">
        <motion.div
          className="h-full rounded-full"
          style={{ background: color }}
          initial={{ width: calm ? `${share * 100}%` : 0 }}
          animate={{ width: `${share * 100}%` }}
          transition={calm ? { duration: 0 } : { duration: 1, ease: [0.2, 0.8, 0.2, 1], delay: 0.2 }}
        />
      </div>
    </div>
  );
}
