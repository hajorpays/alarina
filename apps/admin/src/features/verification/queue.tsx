'use client';

import type { ReviewReason, VerificationCase } from '@alarina/shared';
import { CalendarX2, ChevronRight, CircleHelp, Copy, Fingerprint, UserRoundX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ComponentType } from 'react';
import { Chip } from '@/components/ui/controls';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { ago } from '@/lib/format';
import { decisionLabel, PROVIDER_LABEL, reasonShort } from './copy';
import { DAY_MS, formatWait, waitingSince } from './logic';

const REASON_ICON: Record<ReviewReason | 'NONE', ComponentType<{ className?: string }>> = {
  DOB_MISMATCH: CalendarX2,
  PROVIDER_INCONCLUSIVE: CircleHelp,
  DUPLICATE_IDENTITY: Copy,
  UNDER_18_ON_DOCUMENT: UserRoundX,
  NONE: Fingerprint,
};

export function reasonIcon(r: ReviewReason | null) {
  return REASON_ICON[r ?? 'NONE'];
}

/**
 * The queue as glass rows, oldest first. A row morphs into the case panel (shared layoutId) and
 * slides out once decided.
 */
export function CaseRows({
  cases,
  selectedId,
  now,
  mode,
  onOpen,
}: {
  cases: readonly VerificationCase[];
  selectedId: string | null;
  now: number;
  mode: 'open' | 'decided';
  onOpen: (id: string) => void;
}) {
  const calm = useCalm();
  return (
    <ul className="flex flex-col gap-1.5" aria-label={mode === 'open' ? 'Cases waiting for review' : 'Recently decided cases'}>
      <AnimatePresence mode="popLayout" initial={false}>
        {cases.map((c, i) => {
          const Icon = reasonIcon(c.reason);
          const waited = now - waitingSince(c);
          const late = mode === 'open' && waited > DAY_MS;
          return (
            <motion.li
              key={c.id}
              layout={!calm}
              initial={calm ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { delay: calm ? 0 : Math.min(i, 10) * 0.035 } }}
              exit={calm ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, x: 48, scale: 0.97, transition: { duration: 0.28 } }}
            >
              <motion.button
                type="button"
                layoutId={calm || selectedId === c.id ? undefined : `vcase-${c.id}`}
                onClick={() => onOpen(c.id)}
                whileHover={calm ? undefined : { y: -2 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className={cn(
                  'group flex w-full items-center gap-4 rounded-card bg-[var(--glass)] px-4 py-3 text-left transition-colors hover:bg-[var(--glass-hover)]',
                  selectedId === c.id && 'ring-1 ring-accent',
                )}
              >
                <Icon className={cn('size-5 shrink-0', late ? 'text-warn' : 'text-fg-soft')} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-[12.5px] text-fg" title={c.userId}>
                    {c.userId}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-fg-faint">
                    <span>{PROVIDER_LABEL[c.provider]}</span>
                    {c.resultCode && (
                      <>
                        <span aria-hidden>·</span>
                        <span className="font-mono">{c.resultCode}</span>
                      </>
                    )}
                  </div>
                </div>
                {mode === 'open' ? (
                  <Chip tone={c.reason === 'UNDER_18_ON_DOCUMENT' || c.reason === 'DUPLICATE_IDENTITY' ? 'bad' : 'warn'} className="hidden sm:inline-flex">
                    {reasonShort(c.reason)}
                  </Chip>
                ) : (
                  <Chip tone={c.decision === 'APPROVED' ? 'ok' : 'bad'} className="hidden max-w-[260px] truncate sm:inline-flex">
                    {c.decisionReason ? decisionLabel(c.decisionReason) : c.decision === 'APPROVED' ? 'Approved' : 'Failed'}
                  </Chip>
                )}
                <span className={cn('w-[72px] shrink-0 text-right text-[12.5px] font-semibold tabular-nums', late ? 'text-warn' : 'text-fg-soft')}>
                  {mode === 'open' ? formatWait(waited) : ago(c.reviewedAt)}
                </span>
                <ChevronRight className="size-4 shrink-0 text-fg-faint transition-transform group-hover:translate-x-0.5" />
              </motion.button>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
