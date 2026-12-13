'use client';

import { useState } from 'react';
import { useApi } from '@/lib/query';
import { ago, dayTime, shortId } from '@/lib/format';
import { Chip } from '@/components/ui/controls';
import { CountUp, ErrorNote } from '@/components/ui/data';
import { Sheet } from '@/components/ui/sheet';
import { columns, DataTable } from '@/components/ui/table';
import { Segmented } from '@/components/ui/tabs';
import { Tile, TileHead } from '@/components/ui/tile';
import { Stagger } from '@/motion/stagger';
import {
  countBy,
  partySummary,
  PROPOSAL_STATUS,
  PROPOSAL_TYPE,
  REFERRAL_KIND,
  REFERRAL_STATUS,
  type AdminIntroduction,
  type AdminReferral,
} from './logic';

/** The API caps these lists at 200; it has no cursor, so this shows the latest 200. */
const LIMIT = 200;

const When = ({ iso }: { iso: string | null }) => <span title={iso ? dayTime(iso) : undefined}>{ago(iso)}</span>;
const Id = ({ id }: { id: string | null }) => <span className="font-mono text-[12px] text-fg-soft">{id ? shortId(id) : '—'}</span>;

const ic = columns<AdminIntroduction>();
const INTRO_COLS = ic.columns([
  ic.accessor('id', { header: 'Ref', cell: (c) => <Id id={c.getValue()} />, enableSorting: false }),
  ic.accessor('type', { header: 'Type', cell: (c) => PROPOSAL_TYPE[c.getValue()] }),
  ic.accessor('status', {
    header: 'Status',
    cell: (c) => {
      const s = PROPOSAL_STATUS[c.getValue()];
      return <Chip tone={s.tone}>{s.label}</Chip>;
    },
  }),
  ic.accessor((r) => partySummary(r.parties), { id: 'parties', header: 'People', enableSorting: false }),
  ic.accessor((r) => r.facilitators.length, { id: 'facilitators', header: 'Matchmakers' }),
  ic.accessor('createdAt', { header: 'Created', cell: (c) => <When iso={c.getValue()} /> }),
  ic.accessor('expiresAt', { header: 'Expires', cell: (c) => <When iso={c.getValue()} /> }),
]);

const rc = columns<AdminReferral>();
const REF_COLS = rc.columns([
  rc.accessor('id', { header: 'Ref', cell: (c) => <Id id={c.getValue()} />, enableSorting: false }),
  rc.accessor('kind', { header: 'Kind', cell: (c) => REFERRAL_KIND[c.getValue()] }),
  rc.accessor('status', {
    header: 'Status',
    cell: (c) => {
      const s = REFERRAL_STATUS[c.getValue()];
      return <Chip tone={s.tone}>{s.label}</Chip>;
    },
  }),
  rc.accessor('proposalId', { header: 'Introduction', cell: (c) => <Id id={c.getValue()} />, enableSorting: false }),
  rc.accessor('createdAt', { header: 'Created', cell: (c) => <When iso={c.getValue()} /> }),
  rc.accessor('expiresAt', { header: 'Expires', cell: (c) => <When iso={c.getValue()} /> }),
]);

type View = 'introductions' | 'referrals';

/**
 * Provenance only (CLAUDE.md §6.10 G): types, statuses, roles, timestamps and opaque ids, as the
 * API returns them. Never names, notes, answers or who declined. Every look is audited by the API.
 */
export function IntroductionsAndReferrals() {
  const [view, setView] = useState<View>('introductions');
  const intros = useApi<AdminIntroduction[]>(`/admin/introductions?limit=${LIMIT}`);
  const refs = useApi<AdminReferral[]>(view === 'referrals' ? `/admin/network-referrals?limit=${LIMIT}` : null);
  const [openIntro, setOpenIntro] = useState<AdminIntroduction | null>(null);
  const [openRef, setOpenRef] = useState<AdminReferral | null>(null);

  const introCounts = countBy(intros.data ?? [], ['AWAITING_RESPONSES', 'CONFIRMED', 'QUEUED'] as const, (r) => r.status as 'AWAITING_RESPONSES');
  const refCounts = countBy(refs.data ?? [], ['PENDING', 'EXPLORING', 'SUGGESTED'] as const, (r) => r.status as 'PENDING');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Introductions or referrals"
          value={view}
          onChange={setView}
          options={[
            { value: 'introductions', label: 'Introductions', count: intros.data?.length },
            { value: 'referrals', label: 'Referrals', count: refs.data?.length },
          ]}
        />
        <span className="text-[12px] text-fg-faint">Latest {LIMIT}. Ids and statuses only.</span>
      </div>

      {view === 'introductions' ? (
        <>
          <Stagger key="i" className="grid gap-4 sm:grid-cols-3">
            <Summary tone="sand" label="Awaiting answers" value={intros.data ? introCounts.AWAITING_RESPONSES : null} />
            <Summary tone="mint" label="Confirmed" value={intros.data ? introCounts.CONFIRMED : null} />
            <Summary tone="glass" label="Queued" value={intros.data ? introCounts.QUEUED : null} />
          </Stagger>
          <Tile>
            <TileHead title="Introductions" sub="Newest first" />
            {intros.error ? (
              <ErrorNote error={intros.error} onRetry={() => void intros.refetch()} />
            ) : (
              <DataTable
                columns={INTRO_COLS}
                data={intros.data ?? []}
                loading={intros.isLoading}
                onRowClick={setOpenIntro}
                emptyTitle="Introductions show up here"
                emptyText="As friends suggest pairs and people match, they appear here."
              />
            )}
          </Tile>
        </>
      ) : (
        <>
          <Stagger key="r" className="grid gap-4 sm:grid-cols-3">
            <Summary tone="sand" label="Pending" value={refs.data ? refCounts.PENDING : null} />
            <Summary tone="sky" label="Being explored" value={refs.data ? refCounts.EXPLORING : null} />
            <Summary tone="mint" label="Someone suggested" value={refs.data ? refCounts.SUGGESTED : null} />
          </Stagger>
          <Tile>
            <TileHead title="Network referrals" sub="Newest first" />
            {refs.error ? (
              <ErrorNote error={refs.error} onRetry={() => void refs.refetch()} />
            ) : (
              <DataTable
                columns={REF_COLS}
                data={refs.data ?? []}
                loading={refs.isLoading}
                onRowClick={setOpenRef}
                emptyTitle="Referrals show up here"
                emptyText="When a matchmaker refers a friend through another matchmaker, it appears here."
              />
            )}
          </Tile>
        </>
      )}

      <Sheet open={openIntro !== null} onOpenChange={(v) => !v && setOpenIntro(null)} title="Introduction" description={openIntro ? `Ref ${shortId(openIntro.id)}` : undefined}>
        {openIntro && <IntroDetail p={openIntro} />}
      </Sheet>
      <Sheet open={openRef !== null} onOpenChange={(v) => !v && setOpenRef(null)} title="Referral" description={openRef ? `Ref ${shortId(openRef.id)}` : undefined}>
        {openRef && <RefDetail r={openRef} />}
      </Sheet>
    </div>
  );
}

function Summary({ tone, label, value }: { tone: 'sand' | 'mint' | 'sky' | 'glass'; label: string; value: number | null }) {
  return (
    <Tile tone={tone}>
      <div className="text-[12.5px] font-medium opacity-75">{label}</div>
      <CountUp value={value} className="mt-1 block font-display text-[36px] font-bold leading-none tracking-tight" />
    </Tile>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-edge py-2 text-[13px] last:border-0">
      <span className="text-fg-soft">{k}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}

function IntroDetail({ p }: { p: AdminIntroduction }) {
  const s = PROPOSAL_STATUS[p.status];
  return (
    <div className="flex flex-col gap-5">
      <section>
        <Row k="Type">{PROPOSAL_TYPE[p.type]}</Row>
        <Row k="Status">
          <Chip tone={s.tone}>{s.label}</Chip>
        </Row>
        <Row k="Engine version">{p.engineVersion ?? '—'}</Row>
        <Row k="Created">{dayTime(p.createdAt)}</Row>
        <Row k="Opened">{dayTime(p.activatedAt)}</Row>
        <Row k="Confirmed">{dayTime(p.confirmedAt)}</Row>
        <Row k="Closed">{dayTime(p.closedAt)}</Row>
        <Row k="Expires">{dayTime(p.expiresAt)}</Row>
        <Row k="Disclosures recorded">{p.disclosureEvents}</Row>
        <Row k="Candidate">
          <Id id={p.candidateId} />
        </Row>
        <Row k="Referral">
          <Id id={p.referralId} />
        </Row>
      </section>
      <section>
        <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-fg-faint">People</h4>
        <div className="flex flex-col gap-2">
          {p.parties.map((x, i) => (
            <div key={i} className="glass flex items-center justify-between gap-3 rounded-ctl px-3 py-2 text-[13px]">
              <span>
                <Id id={x.userId} /> {x.fromNomination && <span className="text-fg-faint">· from a nomination</span>}
              </span>
              <span className="flex items-center gap-2">
                {!x.joined ? <Chip>Not joined</Chip> : x.response === 'PENDING' ? <Chip tone="warn">Waiting</Chip> : <Chip tone="neutral">Answered</Chip>}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-fg-faint">Individual answers stay private; nobody learns who said no.</p>
      </section>
      <section>
        <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-fg-faint">Matchmakers</h4>
        {p.facilitators.length ? (
          p.facilitators.map((f, i) => (
            <Row key={i} k={f.role === 'INITIATOR' ? 'Started it' : f.role === 'REFERRING_MATCHMAKER' ? 'Referred' : 'Helped'}>
              <Id id={f.userId} /> <span className="text-fg-faint">· {dayTime(f.createdAt)}</span>
            </Row>
          ))
        ) : (
          <p className="text-[13px] text-fg-soft">Found by the platform, no matchmaker involved.</p>
        )}
      </section>
    </div>
  );
}

function RefDetail({ r }: { r: AdminReferral }) {
  const s = REFERRAL_STATUS[r.status];
  return (
    <section>
      <Row k="Kind">{REFERRAL_KIND[r.kind]}</Row>
      <Row k="Status">
        <Chip tone={s.tone}>{s.label}</Chip>
      </Row>
      <Row k="Referrer">
        <Id id={r.referrerId} />
      </Row>
      <Row k="Friend referred">
        <Id id={r.subjectId} />
      </Row>
      <Row k="Matchmaker asked">
        <Id id={r.recipientId} />
      </Row>
      <Row k="Passed on from">
        <Id id={r.parentId} />
      </Row>
      <Row k="Introduction">
        <Id id={r.proposalId} />
      </Row>
      <Row k="Created">{dayTime(r.createdAt)}</Row>
      <Row k="Answered">{dayTime(r.respondedAt)}</Row>
      <Row k="Closed">{dayTime(r.closedAt)}</Row>
      <Row k="Expires">{dayTime(r.expiresAt)}</Row>
    </section>
  );
}
