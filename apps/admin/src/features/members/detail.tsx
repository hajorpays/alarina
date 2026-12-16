'use client';

import type { AdminMemberDetail, AdminMemberRow } from '@alarina/shared';
import { ArrowLeft, BadgeCheck, CalendarDays, Clock, KeyRound, ShieldAlert, ShieldCheck, UserRound } from 'lucide-react';
import { motion } from 'motion/react';
import { Chip } from '@/components/ui/controls';
import { CountUp, ErrorNote, Ring, Skeleton } from '@/components/ui/data';
import { columns, DataTable } from '@/components/ui/table';
import { Tile, TileHead } from '@/components/ui/tile';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { day } from '@/lib/format';
import { Stagger } from '@/motion/stagger';
import { MemberAction } from './actions';
import { AuditNote, CopyId, Line } from './bits';
import {
  ACCOUNT_STATUS,
  consentLabel,
  countTiles,
  MATCHMAKING_STATUS,
  reasonLabel,
  roleChips,
  SAFETY_EVENT,
  SIGN_IN,
  VERIFICATION,
} from './logic';
import { ProfileTiles } from './profile';
import { useQuietApi } from './quiet';

type Consent = AdminMemberDetail['consents'][number];
const cc = columns<Consent>();
const CONSENT_COLS = cc.columns([
  cc.accessor('type', { header: 'Consent', cell: (c) => <span className="font-semibold">{consentLabel(c.getValue())}</span> }),
  cc.accessor('status', {
    header: 'Status',
    cell: (c) => (
      <Chip tone={c.getValue() === 'GRANTED' ? 'ok' : 'neutral'}>{c.getValue() === 'GRANTED' ? 'Given' : 'Withdrawn'}</Chip>
    ),
  }),
  cc.accessor('policyVersion', { header: 'Policy', cell: (c) => <span className="font-mono text-[12px] text-fg-soft">{c.getValue()}</span> }),
  cc.accessor('grantedAt', { header: 'Given', cell: (c) => day(c.getValue()) }),
  cc.accessor('withdrawnAt', { header: 'Withdrawn', cell: (c) => day(c.getValue()) }),
]);

/** The header: name, masked email, id and chips. Shares a layoutId with the result row it grew from. */
function Header({ m, detail, onBack }: { m: AdminMemberRow; detail?: AdminMemberDetail; onBack: () => void }) {
  const status = ACCOUNT_STATUS[m.status];
  return (
    <Tile layoutId={`member-${m.id}`} className="xl:col-span-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to the lookup"
            className="glass mt-1 grid size-10 shrink-0 place-items-center rounded-full text-fg-soft transition hover:text-fg"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-[28px] font-bold leading-tight tracking-[-0.02em]">{m.firstName ?? 'No first name yet'}</h2>
              <Chip tone={status.tone} dot>
                {status.label}
              </Chip>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-fg-soft">
              <span>{m.emailMasked ?? 'No email on file'}</span>
              <CopyId id={m.id} />
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-3.5" />
                Joined {day(m.createdAt)}
              </span>
            </div>
            {m.roles.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {roleChips(m.roles).map((r) => (
                  <Chip key={r.role} tone={r.staff ? 'accent' : 'neutral'}>
                    {r.label}
                  </Chip>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          {detail ? <MemberAction member={detail} /> : <Skeleton className="h-10 w-28 rounded-pill" />}
          <AuditNote />
        </div>
      </div>
    </Tile>
  );
}

export function MemberDetail({ id, seed, onBack }: { id: string; seed?: AdminMemberRow; onBack: () => void }) {
  const q = useQuietApi<AdminMemberDetail>(`/admin/users/${encodeURIComponent(id)}`);
  const m = q.data;
  const head = m ?? seed;

  if (q.error && !m) {
    return (
      <div className="flex flex-col gap-4">
        {head && <Header m={head} onBack={onBack} />}
        <Tile>
          <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
          <button type="button" onClick={onBack} className="mt-3 text-[13px] font-semibold text-accent underline-offset-4 hover:underline">
            Back to the lookup
          </button>
        </Tile>
      </div>
    );
  }

  return (
    <div className="grid gap-4 xl:grid-cols-12">
      {head ? <Header m={head} detail={m} onBack={onBack} /> : <Skeleton className="h-36 rounded-tile xl:col-span-12" />}
      {m ? <Body m={m} /> : <BodySkeleton />}
    </div>
  );
}

function BodySkeleton() {
  return (
    <>
      {[4, 4, 4, 12, 5, 7].map((span, i) => (
        <Skeleton key={i} className={cn('h-44 rounded-tile', span === 12 ? 'xl:col-span-12' : span === 4 ? 'xl:col-span-4' : span === 5 ? 'xl:col-span-5' : 'xl:col-span-7')} />
      ))}
    </>
  );
}

function Body({ m }: { m: AdminMemberDetail }) {
  const v = VERIFICATION[m.verification.status];
  const mm = MATCHMAKING_STATUS[m.matchmakingStatus];
  const counts = countTiles(m.counts);
  const suspended = m.suspension.suspended;

  return (
    <Stagger className="contents">
      {m.profile && <ProfileTiles id={m.id} p={m.profile} />}

      {/* Account */}
      <Tile className="xl:col-span-4">
        <TileHead title="Account" sub="How they sign in" right={<UserRound className="size-4 opacity-60" />} />
        <Line label="Joined">{day(m.createdAt)}</Line>
        <Line label="Last active">
          {m.lastActiveDay ? (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5 opacity-60" />
              {day(`${m.lastActiveDay}T00:00:00Z`)}
            </span>
          ) : (
            'Not signed in yet'
          )}
        </Line>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {m.signInMethods.length ? (
            m.signInMethods.map((s) => (
              <Chip key={s}>
                <KeyRound className="size-3" />
                {SIGN_IN[s] ?? s}
              </Chip>
            ))
          ) : (
            <span className="text-[12.5px] text-fg-faint">Signs in with an email code once set up</span>
          )}
        </div>
      </Tile>

      {/* Verification */}
      <Tile className="xl:col-span-4">
        <TileHead title="ID verification" sub={m.verification.provider ? `Checked with ${m.verification.provider}` : 'Result only, never evidence'} right={<BadgeCheck className="size-4 opacity-60" />} />
        <div className="flex items-center gap-5">
          <Ring
            value={v.progress}
            size={96}
            stroke={9}
            color={v.tone === 'ok' ? 'var(--ok)' : v.tone === 'bad' ? 'var(--bad)' : v.tone === 'warn' ? 'var(--warn)' : 'var(--fg-faint)'}
            label={v.tone === 'ok' ? <ShieldCheck className="size-7 text-ok" /> : undefined}
          />
          <div className="min-w-0 flex-1">
            <Chip tone={v.tone}>{v.label}</Chip>
            <div className="mt-2 text-[12.5px] text-fg-soft">
              {m.verification.hasProviderReference ? 'Provider reference on file' : 'No provider reference'}
            </div>
            {m.verification.completedAt && <div className="mt-0.5 text-[12.5px] text-fg-soft">Completed {day(m.verification.completedAt)}</div>}
          </div>
        </div>
      </Tile>

      {/* Matchmaking */}
      <Tile tone={m.matchmakingStatus === 'PARTICIPATING' ? 'mint' : 'glass'} className="flex flex-col xl:col-span-4">
        <TileHead title="Matchmaking" sub="Their own choice, never ours" />
        <div className="mt-auto">
          <div className="font-display text-[30px] font-bold leading-tight tracking-tight">{mm.label}</div>
          {m.suspension.matchingRestricted !== null && (
            <div className="mt-2 text-[12.5px] font-semibold opacity-80">
              {m.suspension.matchingRestricted ? 'Removed from matching by the safety team' : 'Not restricted from matching'}
            </div>
          )}
        </div>
      </Tile>

      {/* Who vouched for them (ADR 0064) */}
      <Tile className="xl:col-span-12">
        <TileHead title="Vouched for by" sub="The recommenders who brought them in" right={<ShieldCheck className="size-4 opacity-60" />} />
        {m.vouchedBy.length ? (
          <ul className="flex flex-col gap-2">
            {m.vouchedBy.map((v) => (
              <li key={`${v.recommenderId}-${v.how}-${v.since}`} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-semibold">{v.firstName ?? 'A recommender'}</span>
                  <span className="text-fg-soft"> · {v.how === 'CIRCLE' ? `let them into ${v.circleName ?? 'their circle'}` : 'recommended them'}</span>
                  <span className="text-[12.5px] text-fg-faint"> · since {day(v.since)}</span>
                </span>
                {v.recommenderStatus === 'PAUSED' ? <Chip tone="warn">Recommender paused</Chip> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13.5px] text-fg-soft">Waiting for a recommender to vouch for them. Until then they aren’t shown to anyone.</p>
        )}
      </Tile>

      {/* Counts */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:col-span-12" data-stagger>
        {counts.map((c) => (
          <Tile key={c.key} tone={c.attention ? 'sand' : 'glass'} className="flex min-h-[112px] flex-col p-4">
            <span className="text-[12.5px] font-semibold opacity-75">{c.label}</span>
            <CountUp value={c.value} className="mt-auto block font-display text-[36px] font-bold leading-none tracking-tight" />
          </Tile>
        ))}
      </div>

      {/* Suspension */}
      <Tile tone={suspended ? 'coral' : 'glass'} className="xl:col-span-5">
        <TileHead
          title={suspended ? 'Suspended' : 'In good standing'}
          sub={suspended ? 'Signed out and hidden until restored' : 'Safety decisions, newest first'}
          right={suspended ? <ShieldAlert className="size-4" /> : <ShieldCheck className="size-4 opacity-60" />}
        />
        <Timeline events={m.suspension.history} />
        {suspended && (
          <div className="mt-4">
            <MemberAction member={m} size="sm" />
          </div>
        )}
      </Tile>

      {/* Consents */}
      <Tile className="xl:col-span-7">
        <TileHead title="Consents" sub="What they agreed to, and when" right={<Chip>{m.consents.filter((c) => c.status === 'GRANTED').length} given</Chip>} />
        <DataTable columns={CONSENT_COLS} data={m.consents} emptyTitle="Consents appear as they’re given" />
      </Tile>
    </Stagger>
  );
}

function Timeline({ events }: { events: AdminMemberDetail['suspension']['history'] }) {
  const calm = useCalm();
  if (!events.length) {
    return <p className="text-[13px] opacity-75">A clean record. Decisions about the account will show here.</p>;
  }
  return (
    <ol className="relative ml-1.5 border-l border-current/20 pl-5">
      {events.map((e, i) => {
        const ev = SAFETY_EVENT[e.action] ?? { label: e.action, tone: 'neutral' as const };
        return (
          <motion.li
            key={`${e.createdAt}-${i}`}
            initial={calm ? false : { opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: calm ? 0 : 0.15 + i * 0.06 }}
            className="relative pb-3 last:pb-0"
          >
            <span
              className={cn(
                'absolute -left-[26.5px] top-1 size-3 rounded-full border-2 border-current',
                ev.tone === 'bad' ? 'bg-bad' : ev.tone === 'ok' ? 'bg-ok' : ev.tone === 'warn' ? 'bg-warn' : 'bg-transparent',
              )}
            />
            <div className="text-[13px] font-semibold">{ev.label}</div>
            <div className="text-[12px] opacity-75">
              {reasonLabel(e.reasonCode)} · {day(e.createdAt)}
            </div>
          </motion.li>
        );
      })}
    </ol>
  );
}
