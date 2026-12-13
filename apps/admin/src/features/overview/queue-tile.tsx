'use client';

import type { LucideIcon } from 'lucide-react';
import { CheckCircle2 } from 'lucide-react';
import { Tile, type TileTone } from '@/components/ui/tile';
import { CountUp } from '@/components/ui/data';
import { ago } from '@/lib/format';
import { cn } from '@/lib/cn';
import { LinkTile, SkeletonTile, TileError } from './parts';
import { QUEUE_CAP } from './logic';

export interface QueueTileProps {
  title: string;
  icon: LucideIcon;
  /** Solid tone while something waits; the tile turns mint when the queue is clear. */
  busyTone: TileTone;
  size: { value: number | null; capped: boolean };
  loading: boolean;
  error: unknown;
  refetch?: () => void;
  /** Where the queue is worked; null when the section isn't part of this person's role. */
  href: string | null;
  /** Earliest waiting item (ISO), for "oldest waiting …". */
  oldest?: string | null;
  /** Caption under the number while busy, e.g. "open reports". */
  caption: string;
  /** What a clear queue says, e.g. "All clear. Lovely." */
  clear: string;
  /** Shown when the person can't open the section themselves. */
  handledBy?: string;
  className?: string;
}

/** A "needs action" queue: a big counting number on a solid colour tile. */
export function QueueTile(p: QueueTileProps) {
  const Icon = p.icon;
  if (p.loading) return <SkeletonTile className={p.className} />;
  if (p.error) {
    return (
      <Tile className={cn('h-full', p.className)}>
        <div className="mb-3 flex items-center gap-2 text-[14px] font-semibold">
          <Icon className="size-[18px]" />
          {p.title}
        </div>
        <TileError error={p.error} onRetry={p.refetch} />
      </Tile>
    );
  }
  const busy = (p.size.value ?? 0) > 0;
  const tone: TileTone = p.size.value == null ? 'glass' : busy ? p.busyTone : 'mint';
  return (
    <LinkTile href={p.href} tone={tone} label={`${p.title}: open`} className={cn('flex min-h-[184px] flex-col', p.className)}>
      <div className="flex items-center gap-2 pr-7 text-[14px] font-semibold">
        <Icon className="size-[18px]" />
        {p.title}
      </div>
      <div className="mt-auto pt-6">
        <div className="flex items-baseline gap-1">
          <CountUp value={p.size.value} className="font-display text-[56px] font-bold leading-none tracking-[-0.03em]" />
          {p.size.capped && <span className="font-display text-[28px] font-bold">+</span>}
        </div>
        <div className="mt-2 text-[13px] font-medium opacity-80">
          {busy ? (
            <>
              {p.caption}
              {p.oldest && <span className="opacity-75"> · oldest {ago(p.oldest)}</span>}
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="size-4" />
              {p.clear}
            </span>
          )}
        </div>
        {p.handledBy && !p.href && <div className="mt-1 text-[11.5px] opacity-65">{p.handledBy}</div>}
        {p.size.capped && <div className="mt-1 text-[11.5px] opacity-65">Showing the first {QUEUE_CAP}</div>}
      </div>
    </LinkTile>
  );
}
