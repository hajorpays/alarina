'use client';

import { Activity, PauseCircle, PlayCircle, Sparkles, Users } from 'lucide-react';
import Link from 'next/link';
import type { OpsOverview } from '@alarina/shared';
import { Tile } from '@/components/ui/tile';
import { Button, Chip } from '@/components/ui/controls';
import { CountUp, Ring, Stat } from '@/components/ui/data';
import { ago } from '@/lib/format';
import { LinkTile, Meter, MorphTile } from './parts';
import { pauseSummary } from './logic';

/** Members at a glance; opens into every people and activity figure. Totals only. */
export function PeopleTile({ data, canOpenMembers }: { data: OpsOverview; canOpenMembers: boolean }) {
  const { people, activity } = data;
  return (
    <MorphTile
      id="people"
      title="People"
      description={`Totals only, never anyone in particular · checked ${ago(data.checkedAt)}`}
      className="min-h-[248px]"
      footer={
        canOpenMembers ? (
          <Link href="/members">
            <Button variant="primary" size="sm" icon={<Users className="size-4" />}>
              Open members
            </Button>
          </Link>
        ) : undefined
      }
      panel={
        <div className="grid gap-4 sm:grid-cols-2">
          <Tile className="!p-4">
            <h4 className="mb-3 text-[13px] font-semibold text-fg-soft">People</h4>
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Members" value={people.members} />
              <Stat label="New this week" value={people.newThisWeek} />
              <Stat label="Active profiles" value={people.activeProfiles} />
              <Stat label="Open singles" value={people.openSingles} />
              <Stat label="Suspended" value={people.suspended} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4 border-t border-edge pt-4">
              <Stat label="Staff" value={people.staff} />
              <Stat label="App Store review" value={people.reviewDemo} />
            </div>
          </Tile>
          <Tile className="!p-4">
            <h4 className="mb-3 text-[13px] font-semibold text-fg-soft">Activity</h4>
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Signed in today" value={activity.signedInToday} />
              <Stat label="Messages today" value={activity.messagesToday} />
              <Stat label="Matches this week" value={activity.matchesThisWeek} />
              <Stat label="Introductions waiting" value={activity.introductionsWaiting} />
              <Stat label="Circles" value={activity.circles} />
              <Stat label="Circles started this week" value={activity.circlesThisWeek} />
            </div>
          </Tile>
        </div>
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-[14px] font-semibold">
          <Users className="size-[18px]" />
          People
        </div>
        {people.newThisWeek > 0 && (
          <Chip tone="accent">
            <Sparkles className="size-3" />+{people.newThisWeek.toLocaleString('en-NG')} this week
          </Chip>
        )}
      </div>
      <CountUp value={people.members} className="mt-4 block font-display text-[56px] font-bold leading-none tracking-[-0.03em]" />
      <div className="mt-1 text-[13px] text-fg-soft">members</div>
      <div className="mt-1 text-[12px] text-fg-faint">
        Not counted: {people.staff.toLocaleString('en-NG')} staff · {people.reviewDemo.toLocaleString('en-NG')} App Store review
      </div>
      <div className="mt-5 grid gap-3">
        <Meter label="Active profiles" value={people.activeProfiles} of={people.members} color="var(--hue-mint)" />
        <Meter label="Open singles" value={people.openSingles} of={people.members} color="var(--hue-sky)" />
        <Meter label="Suspended" value={people.suspended} of={people.members} color="var(--hue-coral)" />
      </div>
    </MorphTile>
  );
}

/** Today's pulse, on a dark ink tile. */
export function ActivityTile({ data }: { data: OpsOverview }) {
  const a = data.activity;
  return (
    <Tile tone="ink" className="flex h-full min-h-[248px] flex-col">
      <div className="flex items-center gap-2 text-[14px] font-semibold">
        <Activity className="size-[18px]" />
        Today
      </div>
      <div className="mt-4 grid grid-cols-2 gap-4">
        <Stat label="Signed in" value={a.signedInToday} />
        <Stat label="Messages" value={a.messagesToday} />
      </div>
      <div className="mt-auto grid grid-cols-3 gap-2 border-t border-white/10 pt-4 text-[12px]">
        <Mini label="Matches this week" value={a.matchesThisWeek} />
        <Mini label="Intros waiting" value={a.introductionsWaiting} />
        <Mini label="Circles" value={a.circles} />
      </div>
    </Tile>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <CountUp value={value} className="block font-display text-[20px] font-bold leading-none" />
      <div className="mt-1 opacity-65">{label}</div>
    </div>
  );
}

/** Pause switches: a ring of how many surfaces are running. Opens Operations. */
export function PausesTile({ data, href }: { data: OpsOverview; href: string | null }) {
  const s = pauseSummary(data.pauses);
  const paused = data.pauses.filter((p) => p.paused);
  return (
    <LinkTile href={href} tone={s.allRunning ? 'mint' : 'sand'} label="Pause switches: open operations" className="flex min-h-[248px] flex-col">
      <div className="flex items-center gap-2 pr-7 text-[14px] font-semibold">
        {s.allRunning ? <PlayCircle className="size-[18px]" /> : <PauseCircle className="size-[18px]" />}
        Pause switches
      </div>
      <div className="mt-3 flex flex-1 items-center gap-4">
        <Ring value={s.share} size={104} stroke={10} color="var(--tile-fg)" label={`${s.running}/${s.total}`} sub="running" />
        <div className="min-w-0 text-[12.5px]">
          {s.allRunning ? (
            <p className="font-medium">Everything is running smoothly.</p>
          ) : (
            <ul className="space-y-1">
              {paused.map((p) => (
                <li key={p.surface} className="flex items-start gap-1.5">
                  <PauseCircle className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    <span className="font-semibold">{p.label}</span>
                    {p.updatedAt && <span className="opacity-70"> · {ago(p.updatedAt)}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </LinkTile>
  );
}
