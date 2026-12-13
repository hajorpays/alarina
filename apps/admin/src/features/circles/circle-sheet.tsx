'use client';

import type { AdminCircleDetail, AdminCircleRow } from '@alarina/shared';
import { ArrowUpRight, CalendarDays, Eye, Link2 } from 'lucide-react';
import Link from 'next/link';
import { Chip } from '@/components/ui/controls';
import { CountUp, ErrorNote, Ring, Skeleton } from '@/components/ui/data';
import { Sheet } from '@/components/ui/sheet';
import { allowed, NAV } from '@/lib/nav';
import { day } from '@/lib/format';
import { useStaff } from '@/lib/session';
import { AuditNote, CopyId, Line, SectionLabel } from '../members/bits';
import { useQuietApi } from '../members/quiet';
import { CIRCLE_STATE, circleName, openingLabel, openingProgress, VISIBILITY } from './logic';

/** Opens an account in Members (itself audited there), for staff whose role has Members. */
function LookUp({ id }: { id: string }) {
  const { roles } = useStaff();
  const members = NAV.find((n) => n.href === '/members');
  if (!members || !allowed(members, roles)) return null;
  return (
    <Link
      href={`/members?id=${encodeURIComponent(id)}`}
      className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent underline-offset-4 hover:underline"
    >
      Open account
      <ArrowUpRight className="size-3.5" />
    </Link>
  );
}

/** A circle's detail (ADR 0062): no member names; member ids and join dates only when the API returns them. */
export function CircleSheet({ row, open, onOpenChange }: { row: AdminCircleRow | null; open: boolean; onOpenChange: (v: boolean) => void }) {
  const q = useQuietApi<AdminCircleDetail>(open && row ? `/admin/circles/${encodeURIComponent(row.id)}` : null);
  const d = q.data && q.data.id === row?.id ? q.data : undefined;
  const base = d ?? row;
  const title = base ? (circleName(base, d?.coordinatorFirstName) ?? 'A circle') : 'Circle';

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={base ? <span className="inline-flex items-center gap-2">{CIRCLE_STATE[base.state].hint}</span> : undefined}
    >
      {!base ? null : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={CIRCLE_STATE[base.state].tone} dot>
              {CIRCLE_STATE[base.state].label}
            </Chip>
            {d && (
              <Chip>
                <Eye className="size-3" />
                {VISIBILITY[d.visibility]}
              </Chip>
            )}
            {base.sisterCircleActive && (
              <Chip tone="accent">
                <Link2 className="size-3" />
                Sister circle running
              </Chip>
            )}
          </div>

          <div className="glass flex items-center gap-5 rounded-card p-4">
            {base.state === 'FORMING' ? (
              <Ring value={openingProgress(base.memberCount)} size={104} stroke={9} color="var(--warn)" label={base.memberCount} sub={openingLabel(base.memberCount)} />
            ) : (
              <Ring value={1} size={104} stroke={9} color="var(--ok)" label={<CountUp value={base.memberCount} />} sub="members" />
            )}
            <div className="grid flex-1 grid-cols-2 gap-3">
              <Mini label="Members" value={base.memberCount} />
              <Mini label="Join requests" value={base.openJoinRequests} />
              <Mini label="Active passes" value={base.activePasses} />
              <div>
                <div className="text-[11.5px] text-fg-soft">Created</div>
                <div className="mt-0.5 inline-flex items-center gap-1.5 text-[14px] font-semibold">
                  <CalendarDays className="size-3.5 opacity-60" />
                  {day(base.createdAt)}
                </div>
              </div>
            </div>
          </div>

          <div>
            <SectionLabel>Coordinator</SectionLabel>
            <div className="glass rounded-card px-4 py-2">
              <Line label="First name">{d ? (d.coordinatorFirstName ?? '—') : <Skeleton className="h-4 w-20" />}</Line>
              <Line label="Member ID">
                <CopyId id={base.coordinatorId} />
              </Line>
              <div className="flex justify-end pb-1.5">
                <LookUp id={base.coordinatorId} />
              </div>
            </div>
          </div>

          {q.error && <ErrorNote error={q.error} onRetry={() => void q.refetch()} />}

          {d?.members && (
            <div>
              <SectionLabel>Members ({d.members.length})</SectionLabel>
              <ul className="flex flex-col gap-1">
                {d.members.map((m) => (
                  <li key={m.userId} className="glass flex items-center justify-between gap-3 rounded-ctl px-3.5 py-2 text-[13px]">
                    <CopyId id={m.userId} />
                    <span className="text-fg-soft">{m.joinedAt ? `Joined ${day(m.joinedAt)}` : 'Join date —'}</span>
                    <LookUp id={m.userId} />
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[12px] text-fg-faint">Ids and join dates only, for safety work.</p>
            </div>
          )}
          {d && d.members === null && <p className="text-[12.5px] text-fg-soft">Who’s in a circle stays private for your role.</p>}

          <AuditNote>Opening a circle is recorded in the audit log.</AuditNote>
        </div>
      )}
    </Sheet>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-[11.5px] text-fg-soft">{label}</div>
      <CountUp value={value} className="mt-0.5 block text-[20px] font-bold leading-none" />
    </div>
  );
}
