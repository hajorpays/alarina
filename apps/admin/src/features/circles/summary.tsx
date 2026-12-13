'use client';

import { ADMIN_CIRCLE_STATES, type AdminCircleState } from '@alarina/shared';
import { DoorOpen, Link2, Ticket, UsersRound } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { CountUp, Ring, Skeleton } from '@/components/ui/data';
import { Tile, type TileTone } from '@/components/ui/tile';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { Stagger } from '@/motion/stagger';
import { CIRCLE_STATE, share, type CircleSummary, type StateFilter } from './logic';

const STATE_COLOR: Record<AdminCircleState, string> = {
  FORMING: 'var(--warn)',
  OPEN: 'var(--ok)',
  LISTED: 'var(--accent)',
};

function Big({ tone, icon, label, value, hint }: { tone: TileTone; icon: ReactNode; label: string; value: number; hint: ReactNode }) {
  return (
    <Tile tone={tone} className="flex min-h-[150px] flex-col xl:col-span-4">
      <span className="inline-flex items-center gap-2 text-[13px] font-semibold opacity-85">
        {icon}
        {label}
      </span>
      <div className="mt-auto">
        <CountUp value={value} className="font-display text-[46px] font-bold leading-none tracking-tight" />
        <div className="mt-1.5 text-[12px] opacity-75">{hint}</div>
      </div>
    </Tile>
  );
}

/** The bento over the circles loaded so far; state tiles filter the table below. */
export function CirclesSummary({
  s,
  loading,
  more,
  filter,
  onFilter,
}: {
  s: CircleSummary;
  loading: boolean;
  /** More pages exist, so totals are "so far". */
  more: boolean;
  filter: StateFilter;
  onFilter: (f: StateFilter) => void;
}) {
  const calm = useCalm();
  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-12">
        <Skeleton className="h-[190px] rounded-tile xl:col-span-6" />
        <Skeleton className="h-[190px] rounded-tile xl:col-span-6" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[150px] rounded-tile xl:col-span-4" />
        ))}
      </div>
    );
  }
  const soFar = more ? ' so far' : '';

  return (
    <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-12">
      <Tile tone="ink" className="flex min-h-[190px] flex-col xl:col-span-6">
        <span className="inline-flex items-center gap-2 text-[13px] font-semibold opacity-85">
          <UsersRound className="size-4" />
          Circles in view{soFar}
        </span>
        <div className="mt-auto flex items-end justify-between gap-4">
          <div>
            <CountUp value={s.total} className="font-display text-[56px] font-bold leading-none tracking-tight" />
            <div className="mt-1.5 text-[12.5px] opacity-75">
              <CountUp value={s.members} /> members across them
            </div>
          </div>
          <div className="w-1/2 max-w-[260px]">
            <div className="flex h-3 overflow-hidden rounded-full bg-white/10">
              {ADMIN_CIRCLE_STATES.map((st, i) => (
                <motion.span
                  key={st}
                  initial={calm ? false : { width: 0 }}
                  animate={{ width: `${share(s, st) * 100}%` }}
                  transition={{ duration: 0.9, delay: calm ? 0 : 0.2 + i * 0.08, ease: [0.2, 0.8, 0.2, 1] }}
                  style={{ background: STATE_COLOR[st] }}
                  className="h-full"
                />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] opacity-80">
              {ADMIN_CIRCLE_STATES.map((st) => (
                <span key={st} className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ background: STATE_COLOR[st] }} />
                  {CIRCLE_STATE[st].label} {s.byState[st]}
                </span>
              ))}
            </div>
          </div>
        </div>
      </Tile>

      <div className="grid grid-cols-3 gap-4 sm:col-span-2 xl:col-span-6" data-stagger>
        {ADMIN_CIRCLE_STATES.map((st) => {
          const on = filter === st;
          const pick = () => onFilter(on ? 'ALL' : st);
          return (
            <Tile
              key={st}
              interactive
              role="button"
              tabIndex={0}
              aria-pressed={on}
              onClick={pick}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick())}
              className={cn('flex flex-col items-center gap-2 p-4 text-center', on && 'ring-2 ring-accent')}
            >
              <Ring value={share(s, st)} size={88} stroke={8} color={STATE_COLOR[st]} label={<CountUp value={s.byState[st]} />} />
              <div>
                <div className="text-[13.5px] font-semibold">{CIRCLE_STATE[st].label}</div>
                <div className="text-[11.5px] text-fg-soft">{on ? 'Showing only these' : CIRCLE_STATE[st].hint}</div>
              </div>
            </Tile>
          );
        })}
      </div>

      <Big
        tone={s.openJoinRequests ? 'sand' : 'glass'}
        icon={<DoorOpen className="size-4" />}
        label="Open join requests"
        value={s.openJoinRequests}
        hint={s.waiting ? `Waiting in ${s.waiting} ${s.waiting === 1 ? 'circle' : 'circles'}` : 'Coordinators are all caught up'}
      />
      <Big
        tone={s.sisterActive ? 'sky' : 'glass'}
        icon={<Link2 className="size-4" />}
        label="Sister circles running"
        value={s.sisterActive}
        hint="Circles paired for 7 days"
      />
      <Big
        tone={s.activePasses ? 'mint' : 'glass'}
        icon={<Ticket className="size-4" />}
        label="Active passes"
        value={s.activePasses}
        hint="Friends browsing a circle right now"
      />
    </Stagger>
  );
}
