'use client';

import type { AdminMemberProfile } from '@alarina/shared';
import { Camera, Contact, Heart, MapPin, UsersRound } from 'lucide-react';
import { Chip } from '@/components/ui/controls';
import { Tile, TileHead } from '@/components/ui/tile';
import { day } from '@/lib/format';
import { Line } from './bits';

/** Enum values → plain words ("MARRIAGE_ORIENTED" → "Marriage oriented"). */
export function plain(v: string | null | undefined): string {
  if (!v) return '—';
  const s = v.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const TIMELINE: Record<string, string> = {
  WITHIN_1_2_YEARS: 'Within 1–2 years',
  WITHIN_2_4_YEARS: 'Within 2–4 years',
  NO_FIXED_TIMELINE: 'No fixed timeline',
  UNSURE_ABOUT_MARRIAGE: 'Unsure about marriage',
};

/**
 * The super-admin profile section (ADR 0062 amendment 2). Everything the API returns for a super
 * admin; chats, genotype and faith are never sent, so they can't appear here. Each photo comes from
 * an audited, super-admin-only route.
 */
export function ProfileTiles({ id, p }: { id: string; p: AdminMemberProfile }) {
  const where = [p.area, p.state ? plain(p.state) : null].filter(Boolean).join(', ');
  return (
    <>
      <Tile className="xl:col-span-4">
        <TileHead title="Contact" sub="Super admin view" right={<Contact className="size-4 opacity-60" />} />
        <Line label="Full name">{p.fullName ?? '—'}</Line>
        <Line label="Email">
          <span className="break-all">{p.email ?? '—'}</span>
        </Line>
        <Line label="Phone">{p.phone ?? '—'}</Line>
        <Line label="Relationship status">{plain(p.relationshipStatus)}</Line>
      </Tile>

      <Tile className="xl:col-span-4">
        <TileHead title="Profile" sub={p.profileStatus ? `Matchmaking profile: ${plain(p.profileStatus)}` : 'No matchmaking profile yet'} right={<MapPin className="size-4 opacity-60" />} />
        <Line label="Gender">{plain(p.gender)}</Line>
        <Line label="Looking for">{plain(p.seekingGender)}</Line>
        <Line label="Age">{p.age ?? '—'}</Line>
        <Line label="Lives in">{where || '—'}</Line>
        <Line label="Photos · prompts">
          {p.photoCount} · {p.promptCount}
        </Line>
      </Tile>

      <Tile className="xl:col-span-4">
        <TileHead title="Intentions" sub="In their own words" right={<Heart className="size-4 opacity-60" />} />
        <Line label="Looking for">{plain(p.intention)}</Line>
        <Line label="Marriage timeline">{p.marriageTimeline ? (TIMELINE[p.marriageTimeline] ?? plain(p.marriageTimeline)) : '—'}</Line>
        <Line label="Available to meet">{p.availableToMeet == null ? '—' : p.availableToMeet ? 'Yes' : 'Not right now'}</Line>
        <Line label="In matchmaking since">{p.activatedAt ? day(p.activatedAt) : '—'}</Line>
        {p.withdrawnAt && <Line label="Stepped back">{day(p.withdrawnAt)}</Line>}
      </Tile>

      {p.photoPositions.length > 0 && (
        <Tile className="xl:col-span-12">
          <TileHead title="Photos" sub="Each photo you open is recorded in the audit log" right={<Camera className="size-4 opacity-60" />} />
          <div className="flex gap-3 overflow-x-auto pb-1">
            {p.photoPositions.map((pos) => (
              <a
                key={pos}
                href={`/api/v1/admin/users/${id}/photos/${pos}`}
                target="_blank"
                rel="noreferrer"
                className="relative shrink-0 overflow-hidden rounded-card ring-1 ring-edge transition-transform hover:-translate-y-0.5"
              >
                {/* Same-origin, audited, no-store route; not a public URL, so no next/image. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/v1/admin/users/${id}/photos/${pos}`} alt={`Photo ${pos + 1}`} loading="lazy" className="h-48 w-36 object-cover" />
                {pos === 0 && (
                  <span className="absolute left-2 top-2">
                    <Chip tone="accent">Main</Chip>
                  </span>
                )}
              </a>
            ))}
          </div>
        </Tile>
      )}

      {p.bio && (
        <Tile className="xl:col-span-6">
          <TileHead title="About them" sub="Their profile bio" />
          <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-fg">{p.bio}</p>
        </Tile>
      )}

      <Tile className={p.bio ? 'xl:col-span-6' : 'xl:col-span-12'}>
        <TileHead title="Circles" sub="Run or joined" right={<UsersRound className="size-4 opacity-60" />} />
        {p.circles.length ? (
          <div className="flex flex-wrap gap-1.5">
            {p.circles.map((c) => (
              <Chip key={`${c.role}-${c.id}`} tone={c.role === 'COORDINATOR' ? 'accent' : 'neutral'}>
                {c.name ?? 'Named after its coordinator'} · {c.role === 'COORDINATOR' ? 'Runs it' : 'Member'}
              </Chip>
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-fg-soft">Circles they run or join will show here.</p>
        )}
      </Tile>
    </>
  );
}
