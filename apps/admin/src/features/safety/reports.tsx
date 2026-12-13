'use client';

import type { SafetyQueueItem } from '@alarina/shared';
import { ChevronRight, FileText, Image as ImageIcon, Lock, MessageSquareText, Users, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Chip } from '@/components/ui/controls';
import { Empty, ErrorNote, Skeleton, useNow } from '@/components/ui/data';
import { Segmented } from '@/components/ui/tabs';
import { Tile } from '@/components/ui/tile';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { day } from '@/lib/format';
import { CategoryChip, UrgencyStripe, URGENCY_TEXT } from './bits';
import { countLabel, urgency, waitLabel } from './logic';

export type ReportView = 'OPEN' | 'RESOLVED';

const STATUS = { OPEN: { label: 'New', tone: 'neutral' }, IN_REVIEW: { label: 'In review', tone: 'accent' }, RESOLVED: { label: 'Decided', tone: 'ok' } } as const;

export function ReportsPanel({
  view,
  onView,
  items,
  loading,
  error,
  retry,
  selectedId,
  onSelect,
  subject,
  clearSubject,
}: {
  view: ReportView;
  onView: (v: ReportView) => void;
  items: SafetyQueueItem[];
  loading: boolean;
  error: unknown;
  retry: () => void;
  selectedId: string | null;
  onSelect: (item: SafetyQueueItem) => void;
  subject: string | null;
  clearSubject: () => void;
}) {
  const calm = useCalm();
  const now = useNow();
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Which reports"
            size="sm"
            value={view}
            onChange={onView}
            options={[
              { value: 'OPEN', label: 'Waiting' },
              { value: 'RESOLVED', label: 'Decided' },
            ]}
          />
          {subject && (
            <button onClick={clearSubject} className="glass inline-flex h-8 items-center gap-1.5 rounded-pill px-3 text-[12px] font-semibold">
              <span className="font-mono">{subject}</span>
              <X className="size-3.5" aria-label="Show everyone" />
            </button>
          )}
        </div>
        <span className="text-[12px] text-fg-faint">
          {view === 'OPEN' ? 'Oldest first' : 'Most recent first'} · {countLabel(items.length)}
        </span>
      </div>

      {error ? (
        <ErrorNote error={error} onRetry={retry} />
      ) : loading ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[92px] rounded-tile" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <Tile>
          <Empty title={view === 'OPEN' ? 'All caught up' : 'Decisions will gather here'}>
            {view === 'OPEN' ? 'Every report has been looked at. Thank you for keeping people safe.' : 'Decided cases show up here once made.'}
          </Empty>
        </Tile>
      ) : (
        <motion.ul layout={!calm} className="flex flex-col gap-3">
          <AnimatePresence initial={false} mode="popLayout">
            {items.map((r) => {
              const level = urgency(r.createdAt, now);
              const selected = r.id === selectedId;
              return (
                <motion.li
                  key={r.id}
                  layout={!calm}
                  initial={calm ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0, x: 0, scale: 1 }}
                  exit={calm ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, x: 60, scale: 0.96, transition: { duration: 0.35 } }}
                  transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                >
                  {selected ? (
                    // The row has morphed into the case panel; keep its place in the list.
                    <div className="h-[92px] rounded-tile border border-dashed border-edge" />
                  ) : (
                    <Tile
                      interactive
                      layoutId={`safety-report-${r.id}`}
                      role="button"
                      tabIndex={0}
                      aria-label={`Open case for ${r.subjectRef}`}
                      onClick={() => onSelect(r)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelect(r);
                        }
                      }}
                      className="!py-4 !pl-6 !pr-4"
                    >
                      {view === 'OPEN' && <UrgencyStripe level={level} />}
                      <div className="flex items-center gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <CategoryChip category={r.category} />
                            <Chip tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Chip>
                            {r.legalHold && (
                              <Chip tone="accent">
                                <Lock className="size-3" /> Hold
                              </Chip>
                            )}
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-fg-soft">
                            <span className="font-mono font-semibold text-fg">{r.subjectRef}</span>
                            <span className={cn('inline-flex items-center gap-1', r.reportsAgainstSubject > 1 && 'text-warn')}>
                              <Users className="size-3.5" /> {r.reportsAgainstSubject}
                            </span>
                            {r.hasDetails && (
                              <span className="inline-flex items-center gap-1">
                                <FileText className="size-3.5" /> Details
                              </span>
                            )}
                            {r.evidenceMessages > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <MessageSquareText className="size-3.5" /> {r.evidenceMessages}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className={cn('font-display text-[20px] font-bold leading-none tabular-nums', view === 'OPEN' && URGENCY_TEXT[level])}>
                            {view === 'OPEN' ? waitLabel(r.createdAt, now) : day(r.createdAt)}
                          </div>
                          <div className="mt-1 text-[11px] text-fg-faint">{view === 'OPEN' ? 'waiting' : 'reported'}</div>
                        </div>
                        <ChevronRight className="size-4 shrink-0 text-fg-faint" />
                      </div>
                    </Tile>
                  )}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </motion.ul>
      )}
      <p className="mt-4 flex items-center justify-center gap-1.5 text-[11.5px] text-fg-faint">
        <ImageIcon className="size-3.5" /> Photos and messages appear only inside a case you open.
      </p>
    </div>
  );
}
