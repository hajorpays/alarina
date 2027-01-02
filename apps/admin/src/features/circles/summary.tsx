'use client';

import { DoorOpen, Link2, Ticket, UsersRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { CountUp, Skeleton } from '@/components/ui/data';
import { Tile, type TileTone } from '@/components/ui/tile';
import { Stagger } from '@/motion/stagger';
import type { CircleSummary } from './logic';

function Big({ tone, icon, label, value, hint }: { tone: TileTone; icon: ReactNode; label: string; value: number; hint?: string }) {
  return (
    <Tile tone={tone} className="flex min-h-[132px] flex-col">
      <span className="inline-flex items-center gap-2 text-[13px] font-semibold opacity-85">
        {icon}
        {label}
      </span>
      <div className="mt-auto flex flex-wrap items-baseline gap-x-2.5">
        <CountUp value={value} className="font-display text-[44px] font-bold leading-none tracking-tight" />
        {hint ? <span className="text-[12.5px] opacity-75">{hint}</span> : null}
      </div>
    </Tile>
  );
}

/** Four numbers over the circles in view. The All / Forming / Open / Listed filter sits by the title. */
export function CirclesSummary({ s, loading, more, label }: { s: CircleSummary; loading: boolean; /** More pages exist, so totals are "so far". */ more: boolean; label: string }) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[132px] rounded-tile" />
        ))}
      </div>
    );
  }
  return (
    <Stagger className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <Big tone="ink" icon={<UsersRound className="size-4" />} label={more ? `${label} so far` : label} value={s.total} hint={`${s.members} ${s.members === 1 ? 'member' : 'members'}`} />
      <Big tone={s.openJoinRequests ? 'sand' : 'glass'} icon={<DoorOpen className="size-4" />} label="Asking to join" value={s.openJoinRequests} hint={s.waiting ? `in ${s.waiting} ${s.waiting === 1 ? 'circle' : 'circles'}` : undefined} />
      <Big tone={s.activePasses ? 'mint' : 'glass'} icon={<Ticket className="size-4" />} label="Active passes" value={s.activePasses} />
      <Big tone={s.sisterActive ? 'sky' : 'glass'} icon={<Link2 className="size-4" />} label="Sister circles" value={s.sisterActive} />
    </Stagger>
  );
}
