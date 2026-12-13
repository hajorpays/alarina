'use client';

import { SAFETY_ACTIONS, SAFETY_REASON_CODES, type AppealQueueItem, type SafetyAction, type SafetyReasonCode } from '@alarina/shared';
import { Quote, RotateCcw, Scale } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, Chip } from '@/components/ui/controls';
import { Empty, ErrorNote, Skeleton, useNow } from '@/components/ui/data';
import { Tile } from '@/components/ui/tile';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { day, dayTime } from '@/lib/format';
import { APPEALS, REPORTS, useSafetyPost } from './api';
import { Confirm, UrgencyStripe, URGENCY_TEXT } from './bits';
import { actionErrorMessage, urgency, waitLabel } from './logic';

type Decision = 'KEEP' | 'REVERSE';

const EFFECT: Record<Decision, { title: string; effect: string; cta: string; done: string }> = {
  KEEP: {
    title: 'Keep the decision?',
    effect: 'The suspension stays. They’ll see that it was reviewed the next time they try to sign in.',
    cta: 'Keep decision',
    done: 'Decision kept',
  },
  REVERSE: {
    title: 'Reverse and reinstate?',
    effect:
      'They can sign in again and return to matching, and get one discreet message. Introductions and conversations that closed stay closed.',
    cta: 'Reverse and reinstate',
    done: 'Reinstated',
  },
};

export function AppealsPanel({
  items,
  loading,
  error,
  retry,
  onGone,
}: {
  items: AppealQueueItem[];
  loading: boolean;
  error: unknown;
  retry: () => void;
  onGone: (id: string) => void;
}) {
  const calm = useCalm();
  const now = useNow();
  const [asking, setAsking] = useState<{ item: AppealQueueItem; decision: Decision } | null>(null);
  const decide = useSafetyPost<{ id: string; decision: Decision }, AppealQueueItem>(
    (id) => `/admin/appeals/${id}/decide`,
    (v) => ({ decision: v.decision }),
    [APPEALS, REPORTS],
  );

  if (error) return <ErrorNote error={error} onRetry={retry} />;
  if (loading)
    return (
      <div className="flex flex-col gap-3">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-40 rounded-tile" />
        ))}
      </div>
    );

  return (
    <div>
      <p className="mb-3 text-[12.5px] text-fg-soft">
        Suspended members can ask for a second look. A different reviewer from the one who decided must answer.
      </p>
      {items.length === 0 ? (
        <Tile>
          <Empty title="All caught up">Every appeal has an answer.</Empty>
        </Tile>
      ) : (
        <motion.ul layout={!calm} className="flex flex-col gap-3">
          <AnimatePresence initial={false} mode="popLayout">
            {items.map((a) => {
              const level = urgency(a.appealedAt, now);
              return (
                <motion.li
                  key={a.id}
                  layout={!calm}
                  initial={calm ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0, x: 0 }}
                  exit={calm ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, x: 60, transition: { duration: 0.35 } }}
                  transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                >
                  <Tile className="!pl-6">
                    <UrgencyStripe level={level} />
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Chip tone="bad">{SAFETY_ACTIONS[a.action as SafetyAction] ?? a.action}</Chip>
                          <Chip>{SAFETY_REASON_CODES[a.reasonCode as SafetyReasonCode] ?? a.reasonCode}</Chip>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-fg-soft">
                          <span className="font-mono font-semibold text-fg">{a.subjectRef}</span>
                          <span>Decided {day(a.decidedAt)}</span>
                          <span>Appealed {dayTime(a.appealedAt)}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={cn('font-display text-[20px] font-bold leading-none tabular-nums', URGENCY_TEXT[level])}>
                          {waitLabel(a.appealedAt, now)}
                        </div>
                        <div className="mt-1 text-[11px] text-fg-faint">waiting</div>
                      </div>
                    </div>
                    {a.details ? (
                      <blockquote className="mt-3 flex gap-2 rounded-card bg-[rgb(127_127_127/0.12)] p-3 text-[13px] leading-relaxed whitespace-pre-wrap">
                        <Quote className="mt-0.5 size-3.5 shrink-0 text-fg-faint" />
                        <span>{a.details}</span>
                      </blockquote>
                    ) : (
                      <p className="mt-3 text-[12.5px] text-fg-faint">Their words have passed the retention period.</p>
                    )}
                    <div className="mt-4 flex flex-wrap justify-end gap-2">
                      <Button size="sm" icon={<Scale className="size-3.5" />} onClick={() => setAsking({ item: a, decision: 'KEEP' })}>
                        Keep decision
                      </Button>
                      <Button size="sm" variant="primary" icon={<RotateCcw className="size-3.5" />} onClick={() => setAsking({ item: a, decision: 'REVERSE' })}>
                        Reverse
                      </Button>
                    </div>
                  </Tile>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </motion.ul>
      )}

      <Confirm
        open={asking !== null}
        onOpenChange={(v) => !v && setAsking(null)}
        title={asking ? EFFECT[asking.decision].title : ''}
        effect={asking ? EFFECT[asking.decision].effect : ''}
        confirmLabel={asking ? EFFECT[asking.decision].cta : ''}
        busy={decide.isPending}
        onConfirm={() => {
          if (!asking) return;
          const { item, decision } = asking;
          decide.mutate(
            { id: item.id, decision },
            {
              onSuccess: () => {
                setAsking(null);
                onGone(item.id);
                toast.success(EFFECT[decision].done);
              },
              onError: (e) => {
                setAsking(null);
                toast.error(actionErrorMessage(e));
              },
            },
          );
        }}
      />
    </div>
  );
}
