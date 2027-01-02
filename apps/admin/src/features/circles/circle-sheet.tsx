'use client';

import type { AdminCircleDetail, AdminCircleRow } from '@alarina/shared';
import { ArrowUpRight, Link2 } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Chip } from '@/components/ui/controls';
import { CountUp, ErrorNote, Skeleton } from '@/components/ui/data';
import { Sheet } from '@/components/ui/sheet';
import { allowed, NAV } from '@/lib/nav';
import { day } from '@/lib/format';
import { useStaff } from '@/lib/session';
import { CopyId, SectionLabel } from '../members/bits';
import { PersonRow } from '../members/person-row';
import { useQuietApi } from '../members/quiet';
import { CIRCLE_STATE, circleName, openingLabel, VISIBILITY } from './logic';

/**
 * Someone in a circle. Super admins read a name and press it to open the account; other roles
 * only ever get an id, with a way to open it when Members is part of their role.
 */
function Person({ id, name, right }: { id: string; name: string | null; right?: ReactNode }) {
  const { roles, has } = useStaff();
  const members = NAV.find((n) => n.href === '/members');
  if (has('SUPER_ADMIN')) return <PersonRow id={id} name={name} right={right} />;
  return (
    <div className="flex min-h-[52px] items-center gap-3 border-b border-edge py-2 last:border-b-0">
      <span className="min-w-0 flex-1">
        {name ? <span className="block text-[15px] font-semibold">{name}</span> : null}
        <CopyId id={id} />
      </span>
      {right ? <span className="text-[12.5px] text-fg-soft">{right}</span> : null}
      {members && allowed(members, roles) ? (
        <Link href={`/members?id=${encodeURIComponent(id)}`} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent underline-offset-4 hover:underline">
          Open account
          <ArrowUpRight className="size-3.5" />
        </Link>
      ) : null}
    </div>
  );
}

/** A circle's detail (ADR 0062). Who's in it comes only when the API returns it for the role. */
export function CircleSheet({ row, open, onOpenChange }: { row: AdminCircleRow | null; open: boolean; onOpenChange: (v: boolean) => void }) {
  const q = useQuietApi<AdminCircleDetail>(open && row ? `/admin/circles/${encodeURIComponent(row.id)}` : null);
  const d = q.data && q.data.id === row?.id ? q.data : undefined;
  const base = d ?? row;
  const title = base ? (circleName(base, base.coordinatorName ?? d?.coordinatorFirstName) ?? 'A circle') : 'Circle';

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title}>
      {!base ? null : (
        <div className="flex flex-col gap-7">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={CIRCLE_STATE[base.state].tone} dot>
              {CIRCLE_STATE[base.state].label}
              {base.state === 'FORMING' ? ` · ${openingLabel(base.memberCount)}` : ''}
            </Chip>
            {d && d.visibility !== 'PUBLIC' && <Chip>{VISIBILITY[d.visibility]}</Chip>}
            {base.sisterCircleActive && (
              <Chip tone="accent">
                <Link2 className="size-3" />
                Sister circle
              </Chip>
            )}
            <Chip>Since {day(base.createdAt)}</Chip>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <Figure label="Members" value={base.memberCount} />
            <Figure label="Asking to join" value={base.openJoinRequests} />
            <Figure label="Active passes" value={base.activePasses} />
          </div>

          <div>
            <SectionLabel>Coordinator</SectionLabel>
            {d ? <Person id={base.coordinatorId} name={base.coordinatorName ?? d.coordinatorFirstName} /> : <Skeleton className="h-[52px] rounded-ctl" />}
          </div>

          {q.error && <ErrorNote error={q.error} onRetry={() => void q.refetch()} />}

          {d?.members && d.members.length > 0 && (
            <div>
              <SectionLabel>Members</SectionLabel>
              {d.members.map((m) => (
                <Person key={m.userId} id={m.userId} name={m.name} right={m.joinedAt ? `Joined ${day(m.joinedAt)}` : undefined} />
              ))}
            </div>
          )}
          {d && d.members === null && <p className="text-[13px] text-fg-soft">Who’s in a circle stays private for your role.</p>}
        </div>
      )}
    </Sheet>
  );
}

function Figure({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <CountUp value={value} className="block font-display text-[36px] font-bold leading-none tracking-tight" />
      <div className="mt-1.5 text-[12.5px] text-fg-soft">{label}</div>
    </div>
  );
}
