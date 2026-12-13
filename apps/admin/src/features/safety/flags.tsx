'use client';

import { Check, ImageOff, ListFilter } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/controls';
import { CountUp, Empty, ErrorNote, Skeleton, useNow } from '@/components/ui/data';
import { Tile } from '@/components/ui/tile';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { dayTime } from '@/lib/format';
import { FLAGS, useSafetyPost } from './api';
import { UrgencyStripe } from './bits';
import { actionErrorMessage, urgency, waitLabel } from './logic';

/** GET /admin/safety-flags (SafetyReviewService.flags): pseudonymous, counts only. */
export interface SafetyFlag {
  id: string;
  subjectRef: string;
  kind: string;
  count: number;
  createdAt: string;
}

const KIND: Record<string, { title: string; unit: string }> = {
  SENSITIVE_PHOTOS: { title: 'Repeated flagged photos', unit: 'chat photos our check flagged' },
};

export function FlagsPanel({
  items,
  loading,
  error,
  retry,
  openReportsFor,
  showReports,
  onGone,
}: {
  items: SafetyFlag[];
  loading: boolean;
  error: unknown;
  retry: () => void;
  /** Waiting reports about a subjectRef, from the reports queue already loaded. */
  openReportsFor: (subjectRef: string) => number;
  showReports: (subjectRef: string) => void;
  onGone: (id: string) => void;
}) {
  const calm = useCalm();
  const now = useNow();
  const resolve = useSafetyPost<{ id: string }>((id) => `/admin/safety-flags/${id}/resolve`, () => undefined, [FLAGS]);

  if (error) return <ErrorNote error={error} onRetry={retry} />;
  if (loading)
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-48 rounded-tile" />
        ))}
      </div>
    );

  return (
    <div>
      <p className="mb-3 text-[12.5px] text-fg-soft">
        Raised when one person sends several chat photos our check thinks may be sexual. The photos stay blurred in the chats; you
        see counts only. Marking a flag reviewed doesn’t change the account — to act, decide a report about them.
      </p>
      {items.length === 0 ? (
        <Tile>
          <Empty title="All clear">The photo check hasn’t raised anything that needs you.</Empty>
        </Tile>
      ) : (
        <motion.div layout={!calm} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence initial={false} mode="popLayout">
            {items.map((f) => {
              const kind = KIND[f.kind] ?? { title: f.kind, unit: 'flagged items' };
              const reports = openReportsFor(f.subjectRef);
              const level = urgency(f.createdAt, now);
              const busy = resolve.isPending && resolve.variables?.id === f.id;
              return (
                <motion.div
                  key={f.id}
                  layout={!calm}
                  initial={calm ? false : { opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={calm ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.9, y: -12, transition: { duration: 0.3 } }}
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                >
                  <Tile tone="sand" className="flex h-full flex-col !pl-6">
                    <UrgencyStripe level={level} />
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2 text-[14px] font-semibold">
                        <ImageOff className="size-4" /> {kind.title}
                      </div>
                      <span className={cn('text-[12px] font-semibold', level === 'overdue' ? 'opacity-100' : 'opacity-70')}>
                        {waitLabel(f.createdAt, now)}
                      </span>
                    </div>
                    <div className="mt-4 flex items-end gap-2">
                      <CountUp value={f.count} className="font-display text-[44px] font-bold leading-none tracking-tight" />
                      <span className="pb-1 text-[12.5px] leading-tight opacity-75">{kind.unit}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
                      <span className="font-mono font-semibold">{f.subjectRef}</span>
                      <span className="opacity-70">· raised {dayTime(f.createdAt)}</span>
                    </div>
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                      {reports > 0 && (
                        <Button size="sm" variant="ghost" className="!text-current" icon={<ListFilter className="size-3.5" />} onClick={() => showReports(f.subjectRef)}>
                          {reports} waiting {reports === 1 ? 'report' : 'reports'}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="glass"
                        className="ml-auto"
                        busy={busy}
                        icon={<Check className="size-3.5" />}
                        onClick={() =>
                          resolve.mutate(
                            { id: f.id },
                            {
                              onSuccess: () => {
                                onGone(f.id);
                                toast.success('Flag marked reviewed');
                              },
                              onError: (e) => toast.error(actionErrorMessage(e)),
                            },
                          )
                        }
                      >
                        Mark reviewed
                      </Button>
                    </div>
                  </Tile>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}
    </div>
  );
}
