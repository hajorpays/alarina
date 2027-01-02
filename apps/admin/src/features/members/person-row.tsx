'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

/** One person by name; pressing it opens their account (an audited view). Super admins only. */
export function PersonRow({ id, name, sub, right }: { id: string; name: string | null; sub?: ReactNode; right?: ReactNode }) {
  return (
    <Link href={`/members?id=${encodeURIComponent(id)}`} className="group flex min-h-[56px] items-center gap-3 border-b border-edge py-2.5 last:border-b-0">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{name ?? 'Still setting up'}</span>
        {sub ? <span className="block truncate text-[12.5px] text-fg-soft">{sub}</span> : null}
      </span>
      {right ? <span className="shrink-0 text-[12.5px] tabular-nums text-fg-soft">{right}</span> : null}
      <ChevronRight className="size-4 shrink-0 text-fg-faint transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
