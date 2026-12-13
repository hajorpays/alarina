'use client';

import type { SafetyQueueItem } from '@alarina/shared';
import { motion } from 'motion/react';
import { ArrowUpRight, Flag, ImageOff, Scale } from 'lucide-react';
import type { ReactNode } from 'react';
import { CountUp, Ring, Skeleton } from '@/components/ui/data';
import { Tile, TileHead, type TileTone } from '@/components/ui/tile';
import { useCalm } from '@/lib/appearance';
import { Stagger } from '@/motion/stagger';
import { categoryCounts, QUEUE_CAP, shareWaitingUnder } from './logic';

function CountTile({
  tone,
  icon,
  label,
  value,
  hint,
  onClick,
}: {
  tone: TileTone;
  icon: ReactNode;
  label: string;
  value: number | undefined;
  hint: ReactNode;
  onClick: () => void;
}) {
  return (
    <Tile
      tone={tone}
      interactive
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick())}
      className="flex min-h-[156px] flex-col"
    >
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-2 text-[13px] font-semibold opacity-85">
          {icon}
          {label}
        </span>
        <ArrowUpRight className="size-4 opacity-60" />
      </div>
      <div className="mt-auto">
        <div className="flex items-baseline gap-1">
          <CountUp value={value} className="font-display text-[46px] font-bold leading-none tracking-tight" />
          {value !== undefined && value >= QUEUE_CAP && <span className="text-[22px] font-bold">+</span>}
        </div>
        <div className="mt-1.5 text-[12px] opacity-75">{hint}</div>
      </div>
    </Tile>
  );
}

export function SafetySummary({
  reports,
  flags,
  appeals,
  now,
  go,
}: {
  reports: SafetyQueueItem[] | undefined;
  flags: number | undefined;
  appeals: number | undefined;
  now: number;
  go: (tab: 'reports' | 'flags' | 'appeals') => void;
}) {
  const calm = useCalm();
  const inReview = reports?.filter((r) => r.status === 'IN_REVIEW').length;
  const fresh = reports ? shareWaitingUnder(reports, now) : undefined;
  const cats = reports ? categoryCounts(reports) : [];
  const max = Math.max(1, ...cats.map((c) => c.count));

  return (
    <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-12">
      <div className="xl:col-span-3">
        <CountTile
          tone={reports?.length ? 'coral' : 'glass'}
          icon={<Flag className="size-4" />}
          label="Open reports"
          value={reports?.length}
          hint={inReview ? `${inReview} in review` : 'Oldest first below'}
          onClick={() => go('reports')}
        />
      </div>
      <div className="xl:col-span-3">
        <CountTile
          tone={flags ? 'sand' : 'glass'}
          icon={<ImageOff className="size-4" />}
          label="Photo flags"
          value={flags}
          hint="Repeat senders of flagged photos"
          onClick={() => go('flags')}
        />
      </div>
      <div className="xl:col-span-3">
        <CountTile
          tone={appeals ? 'sky' : 'glass'}
          icon={<Scale className="size-4" />}
          label="Appeals waiting"
          value={appeals}
          hint="A second look at suspensions"
          onClick={() => go('appeals')}
        />
      </div>
      <Tile className="flex min-h-[156px] items-center gap-4 xl:col-span-3">
        {fresh === undefined ? (
          <Skeleton className="size-[104px] rounded-full" />
        ) : (
          <Ring
            value={fresh ?? 0}
            size={104}
            stroke={9}
            color="var(--ok)"
            label={fresh === null ? '—' : `${Math.round(fresh * 100)}%`}
            sub={fresh === null ? 'clear' : 'fresh'}
          />
        )}
        <div className="min-w-0">
          <div className="text-[14px] font-semibold">Under a day old</div>
          <p className="mt-1 text-[12px] leading-snug text-fg-soft">Share of waiting reports that arrived in the last 24 hours.</p>
        </div>
      </Tile>
      {cats.length > 0 && (
        <Tile className="sm:col-span-2 xl:col-span-12">
          <TileHead title="What people are reporting" sub="Waiting reports by category" />
          <div className="grid gap-x-8 gap-y-2.5 md:grid-cols-2">
            {cats.map((c, i) => (
              <div key={c.key} className="flex items-center gap-3 text-[12.5px]">
                <span className="w-52 shrink-0 truncate text-fg-soft">{c.label}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[rgb(127_127_127/0.18)]">
                  <motion.div
                    className={c.key === 'UNDERAGE' || c.key === 'SAFETY_CONCERN' ? 'h-full rounded-full bg-bad' : 'h-full rounded-full bg-accent'}
                    initial={calm ? false : { width: 0 }}
                    animate={{ width: `${(c.count / max) * 100}%` }}
                    transition={calm ? { duration: 0 } : { duration: 0.9, delay: 0.15 + i * 0.06, ease: [0.2, 0.8, 0.2, 1] }}
                  />
                </div>
                <span className="w-6 text-right font-semibold tabular-nums">{c.count}</span>
              </div>
            ))}
          </div>
        </Tile>
      )}
    </Stagger>
  );
}
