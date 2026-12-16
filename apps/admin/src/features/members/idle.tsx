'use client';

import { ADMIN_ID_PREFIX_MIN } from '@alarina/shared';
import { AtSign, EyeOff, Fingerprint, ScrollText } from 'lucide-react';
import type { ReactNode } from 'react';
import { Tile } from '@/components/ui/tile';
import { Stagger } from '@/motion/stagger';

function Point({ icon, title, children, tone = 'glass' }: { icon: ReactNode; title: string; children: ReactNode; tone?: 'glass' | 'sky' }) {
  return (
    <Tile tone={tone} className="flex min-h-[150px] flex-col">
      <span className="opacity-80">{icon}</span>
      <div className="mt-auto">
        <div className="text-[15px] font-semibold">{title}</div>
        <p className="mt-1 text-[12.5px] opacity-75">{children}</p>
      </div>
    </Tile>
  );
}

/** Before a lookup: why there's no member list, and how to find the person a ticket is about. */
export function IdleExplainer() {
  return (
    <Stagger className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <Point tone="sky" icon={<EyeOff className="size-5" />} title="Private by design">
        Nobody browses members on MyAlárinà, staff included. Look up one person, for one reason.
      </Point>
      <Point icon={<AtSign className="size-5" />} title="Their full email">
        The whole address, exactly. Part of an email or a name won’t find anyone.
      </Point>
      <Point icon={<Fingerprint className="size-5" />} title="Or their member ID">
        At least the first {ADMIN_ID_PREFIX_MIN} characters, from a ticket, case or audit row.
      </Point>
      <Point icon={<ScrollText className="size-5" />} title="Every look is recorded">
        Searches and opened accounts go to the audit log. What you type is never stored.
      </Point>
    </Stagger>
  );
}
