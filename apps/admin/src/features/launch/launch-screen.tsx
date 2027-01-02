'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { CIRCLE_GOAL, type AdminLaunchView, type Breakdown, type LaunchGoal } from '@alarina/shared';
import { Page } from '@/components/shell/page';
import { ConfirmSheet } from '@/components/ui/confirm';
import { Chip } from '@/components/ui/controls';
import { CountUp, ErrorNote, Skeleton } from '@/components/ui/data';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { ago } from '@/lib/format';
import { useApi, useApiRequest } from '@/lib/query';
import { Stagger } from '@/motion/stagger';
import { goalProgress, readiness, toGo } from './logic';

const PATH = '/admin/launch';

/** Founding Circles (ADR 0083): the one switch, and whether there's enough here to open. */
export function LaunchScreen() {
  const qc = useQueryClient();
  const { data, isLoading, error, refetch } = useApi<AdminLaunchView>(PATH, { refetchInterval: 180_000 });
  const [asking, setAsking] = useState(false);
  const flip = useApiRequest<{ founding: boolean }, AdminLaunchView>((v) => ({ method: 'PUT', path: PATH, body: v }), [PATH]);
  const on = data?.founding ?? false;
  const r = data ? readiness(data) : null;

  function confirm() {
    flip.mutate(
      { founding: !on },
      {
        onSuccess: (v) => {
          qc.setQueryData([PATH], v);
          toast.success(v.founding ? 'Founding Circles is on' : 'MyAlárinà is open to everyone');
          setAsking(false);
        },
      },
    );
  }

  return (
    <Page title="Launch" sub="Circles first, then everyone." chips={data ? <Chip tone={on ? 'warn' : 'ok'} dot>{on ? 'Founding Circles' : 'Open to everyone'}</Chip> : null}>
      {error ? <ErrorNote error={error} onRetry={() => void refetch()} /> : null}
      {isLoading || !data || !r ? (
        error ? null : (
          <div className="flex flex-col gap-10">
            <Skeleton className="h-[330px] rounded-[32px]" />
            <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
              <Skeleton className="h-[170px] rounded-tile" />
              <Skeleton className="h-[170px] rounded-tile" />
            </div>
          </div>
        )
      ) : (
        <Stagger className="flex flex-col gap-10">
          {data.recommendersWaiting > 0 && (
            <Link data-stagger href="/recommenders" className="group -mb-4 flex items-center gap-3 text-[15px] font-semibold text-accent">
              <span>
                {data.recommendersWaiting} {data.recommendersWaiting === 1 ? 'recommender is' : 'recommenders are'} waiting for you. Their friends see nothing until you approve.
              </span>
              <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-1" />
            </Link>
          )}

          <Road v={data} on={on} line={r.line} onAsk={() => { flip.reset(); setAsking(true); }} />

          <div data-stagger className="grid gap-10 lg:grid-cols-2 lg:gap-16">
            <Balance b={data.byGender} g={goal(data, 'BALANCE')} />
            <Fits g={goal(data, 'FITS')} />
          </div>

          <Circles v={data} />
        </Stagger>
      )}

      <ConfirmSheet
        open={asking}
        onOpenChange={(v) => !v && !flip.isPending && setAsking(false)}
        title={on ? 'Open to everyone?' : 'Start Founding Circles?'}
        effect={
          on
            ? 'Singles who chose to be seen by everyone who fits start seeing each other straight away.'
            : 'Discover shows “Opening soon” and singles outside each other’s circles stop seeing each other. Circles, chats and matches carry on.'
        }
        confirmLabel={on ? 'Open now' : 'Start now'}
        busy={flip.isPending}
        error={flip.error}
        onConfirm={confirm}
      >
        {on && r && !r.ready ? <p className="text-[13px] font-medium text-warn">{r.line} You can still open.</p> : null}
        <p className="text-[12.5px] text-fg-faint">Takes effect everywhere within 10 seconds. You can change it back. Recorded in the audit log.</p>
      </ConfirmSheet>
    </Page>
  );
}

const goal = (v: AdminLaunchView, key: LaunchGoal['key']): LaunchGoal => v.goals.find((g) => g.key === key)!;
const H = 'font-display text-[22px] font-bold tracking-tight';

/** The one question, answered: how far to the number that makes opening worth it. */
function Road({ v, on, line, onAsk }: { v: AdminLaunchView; on: boolean; line: string; onAsk: () => void }) {
  const calm = useCalm();
  const g = goal(v, 'LAGOS');
  const share = goalProgress(g);
  const elsewhere = v.byState.cells.filter((c) => c.key !== 'LAGOS').sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
  return (
    <section data-stagger className="overflow-hidden rounded-[32px] bg-tile-ink p-6 text-white md:p-10">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-8">
        <div>
          <div className="flex items-baseline gap-3">
            {g.value === null ? (
              <span className="font-display text-[56px] font-extrabold leading-none tracking-tighter md:text-[80px]">Early days</span>
            ) : (
              <>
                <CountUp value={g.value} className="font-display text-[88px] font-extrabold leading-[0.85] tracking-tighter md:text-[136px]" />
                <span className="font-display text-[26px] font-bold tracking-tight text-white/45 md:text-[34px]">of {g.target}</span>
              </>
            )}
          </div>
          <p className="mt-4 text-[17px] font-medium text-white/80">{g.value === null ? 'Lagos shows here from five vouched singles.' : 'vouched singles in Lagos'}</p>
        </div>
        <div className="flex flex-col items-start gap-3 md:items-end">
          <button
            onClick={onAsk}
            className="group inline-flex h-14 items-center gap-3 rounded-full bg-white pl-7 pr-2 text-[17px] font-bold text-[#111114] transition-transform active:scale-[0.97]"
          >
            {on ? 'Open to everyone' : 'Start Founding Circles'}
            <span className="grid size-10 place-items-center rounded-full bg-accent text-white transition-transform group-hover:translate-x-0.5">
              <ArrowRight className="size-5" />
            </span>
          </button>
          <p className="text-[13.5px] text-white/60">{line}</p>
        </div>
      </div>

      <div className="mt-10 h-5 overflow-hidden rounded-full bg-white/12" role="img" aria-label={`${Math.round(share * 100)}% of the way`}>
        <motion.div
          className="h-full rounded-full bg-accent"
          initial={calm ? false : { width: 0 }}
          animate={{ width: `${share * 100}%` }}
          transition={calm ? { duration: 0 } : { duration: 1.1, ease: [0.22, 0.9, 0.24, 1] }}
        />
      </div>
      <div className="mt-5 flex flex-wrap gap-x-7 gap-y-2 text-[14px] text-white/60">
        <span>
          <b className="text-white">{v.vouchedSingles}</b> everywhere
        </span>
        <span>
          <b className="text-white">{v.openOnDay}</b> ready for opening day
        </span>
        {elsewhere.slice(0, 4).map((c) => (
          <span key={c.key}>
            <b className="text-white">{c.count ?? 'Under 5'}</b> {c.label}
          </span>
        ))}
      </div>
    </section>
  );
}

/** Women and men as one bar, so the balance is something you see rather than work out. */
function Balance({ b, g }: { b: Breakdown; g: LaunchGoal }) {
  const calm = useCalm();
  const women = b.cells.find((c) => c.key === 'WOMAN')?.count ?? null;
  const men = b.cells.find((c) => c.key === 'MAN')?.count ?? null;
  const known = women !== null && men !== null && women + men > 0;
  const share = known ? (women / (women + men)) * 100 : 50;
  return (
    <section>
      <h3 className={H}>{!known ? 'Women and men' : g.met ? 'Nicely balanced' : women > men ? 'Bring in more men' : 'Bring in more women'}</h3>
      <div className="mt-5 flex h-24 gap-1.5">
        <motion.div
          className="flex flex-col justify-end rounded-[22px] bg-accent p-4 text-accent-fg"
          initial={calm ? false : { width: '50%' }}
          animate={{ width: `${share}%` }}
          transition={calm ? { duration: 0 } : { duration: 0.9, ease: [0.22, 0.9, 0.24, 1] }}
        >
          <span className="font-display text-[28px] font-extrabold leading-none tracking-tight">{women ?? '—'}</span>
          <span className="text-[13px] font-semibold">Women</span>
        </motion.div>
        <div className="flex flex-1 flex-col justify-end rounded-[22px] bg-fg p-4 text-[var(--bg)]">
          <span className="font-display text-[28px] font-extrabold leading-none tracking-tight">{men ?? '—'}</span>
          <span className="text-[13px] font-semibold">Men</span>
        </div>
      </div>
      <p className="mt-3 text-[14px] text-fg-soft">{known ? `Neither side above ${g.target}%. It’s ${g.value}% now.` : 'Shows once there are at least five of each.'}</p>
    </section>
  );
}

/** "5 in 10 singles": ten people, filled in. */
function Fits({ g }: { g: LaunchGoal }) {
  const calm = useCalm();
  const n = g.value === null ? 0 : Math.round(g.value / 10);
  const want = Math.round(g.target / 10);
  return (
    <section>
      <h3 className={H}>{g.value === null ? 'People who fit' : `${n} in 10 have people to meet`}</h3>
      <div className="mt-5 flex h-24 items-end justify-between" role="img" aria-label={g.value === null ? 'Not enough people to count yet' : `${g.value}% have at least five people who fit`}>
        {Array.from({ length: 10 }, (_, i) => (
          <motion.svg
            key={i}
            viewBox="0 0 24 56"
            className={cn('h-full w-[8.5%]', i < n ? 'fill-accent' : i < want ? 'fill-fg/35' : 'fill-fg/12')}
            initial={calm ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={calm ? { duration: 0 } : { delay: 0.05 * i, duration: 0.32 }}
          >
            <circle cx="12" cy="8" r="7.5" />
            <path d="M2 31a10 10 0 0 1 20 0v17a8 8 0 0 1-8 8h-4a8 8 0 0 1-8-8z" />
          </motion.svg>
        ))}
      </div>
      <p className="mt-3 text-[14px] text-fg-soft">{g.value === null ? 'Shows once five singles are ready for opening day.' : `At least five who fit, both ways. Aim for ${want} in 10.`}</p>
    </section>
  );
}

function Circles({ v }: { v: AdminLaunchView }) {
  const { total, atGoal, short } = v.circles;
  return (
    <section data-stagger>
      <div className="flex items-baseline justify-between gap-4">
        <h3 className={H}>{short.length ? 'Nearly there' : total ? `Every circle has ${CIRCLE_GOAL}` : 'The first circles land here'}</h3>
        {total ? <p className="text-[14px] text-fg-soft">{`${atGoal} of ${total} circles have ${CIRCLE_GOAL}`}</p> : null}
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-x-16 lg:grid-cols-2">
        {short.map((c) => (
          <li key={c.id} className="flex items-center gap-5 border-b border-[rgb(127_127_127/0.18)] py-4">
            <span className="w-9 shrink-0 font-display text-[34px] font-extrabold leading-none tracking-tighter tabular-nums">{c.members}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] font-semibold">{c.name ?? 'Unnamed circle'}</p>
              <p className="truncate text-[13px] text-fg-soft">{c.awaitingApproval ? 'Waiting for your approval' : `${toGo(c.members)} · started ${ago(c.createdAt)}`}</p>
            </div>
            <div className="flex w-16 shrink-0 gap-1 sm:w-28" role="img" aria-label={`${c.members} of ${CIRCLE_GOAL} in`}>
              {Array.from({ length: CIRCLE_GOAL }, (_, i) => (
                <span key={i} className={cn('h-1.5 flex-1 rounded-full', i < c.members ? 'bg-accent' : 'bg-[rgb(127_127_127/0.25)]')} />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
