'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useState } from 'react';
import { CIRCLE_GOAL, type AdminLaunchView, type Breakdown, type LaunchGoal } from '@alarina/shared';
import { Page } from '@/components/shell/page';
import { CountUp, ErrorNote, Skeleton } from '@/components/ui/data';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { ago, dayTime } from '@/lib/format';
import { useApi, useApiRequest } from '@/lib/query';
import { Stagger } from '@/motion/stagger';
import { goalProgress, readiness } from './logic';
import { SwitchSheet } from './switch-sheet';

const PATH = '/admin/launch';

/** Founding Circles (ADR 0083): the one switch, and whether there's enough here to open. */
export function LaunchScreen() {
  const qc = useQueryClient();
  const { data, isLoading, error, refetch } = useApi<AdminLaunchView>(PATH, { refetchInterval: 180_000 });
  // What was asked stays as it was while the pop-up is up, even though the switch itself has moved.
  const [ask, setAsk] = useState<{ open: boolean; opening: boolean; done: boolean }>({ open: false, opening: false, done: false });
  const flip = useApiRequest<{ founding: boolean }, AdminLaunchView>((v) => ({ method: 'PUT', path: PATH, body: v }), [PATH]);
  const on = data?.founding ?? false;
  const r = data ? readiness(data) : null;

  function confirm() {
    if (flip.isPending || ask.done) return;
    flip.mutate(
      { founding: !ask.opening },
      {
        onSuccess: (v) => {
          qc.setQueryData([PATH], v);
          // The pop-up stays and says so; only Done closes it, so a second press can't undo it.
          setAsk((a) => ({ ...a, done: true }));
        },
      },
    );
  }

  return (
    <Page title="Launch">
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
                {data.recommendersWaiting} {data.recommendersWaiting === 1 ? 'recommender is' : 'recommenders are'} waiting
              </span>
              <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-1" />
            </Link>
          )}

          <Road v={data} on={on} onAsk={() => { flip.reset(); setAsk({ open: true, opening: on, done: false }); }} />

          <div data-stagger className="grid gap-10 lg:grid-cols-2 lg:gap-16">
            <Balance b={data.byGender} g={goal(data, 'BALANCE')} />
            <Fits g={goal(data, 'FITS')} />
          </div>

          <Circles v={data} />
        </Stagger>
      )}

      <SwitchSheet open={ask.open} opening={ask.opening} done={ask.done} met={r?.met ?? 0} total={r?.total ?? 3} busy={flip.isPending} error={flip.error} onClose={() => setAsk((a) => ({ ...a, open: false }))} onConfirm={confirm} />
    </Page>
  );
}

const goal = (v: AdminLaunchView, key: LaunchGoal['key']): LaunchGoal => v.goals.find((g) => g.key === key)!;
const H = 'font-display text-[22px] font-bold tracking-tight';

/** The one question, answered: how far to the number that makes opening worth it. */
function Road({ v, on, onAsk }: { v: AdminLaunchView; on: boolean; onAsk: () => void }) {
  const calm = useCalm();
  const g = goal(v, 'LAGOS');
  const share = goalProgress(g);
  const elsewhere = v.byState.cells.filter((c) => c.key !== 'LAGOS').sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
  return (
    <section data-stagger className="overflow-hidden rounded-[32px] bg-tile-ink text-white">
      {/* On: a band you can't miss. It slides open the moment the switch moves. */}
      <AnimatePresence initial={false}>
        {on ? (
          <motion.div
            role="status"
            initial={calm ? false : { height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            transition={calm ? { duration: 0 } : { duration: 0.42, ease: [0.22, 0.9, 0.24, 1] }}
            className="overflow-hidden bg-accent text-accent-fg"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 py-5 md:px-10">
              <span className="relative grid size-3 place-items-center" aria-hidden>
                {calm ? null : <motion.span className="absolute size-3 rounded-full bg-white" animate={{ scale: [1, 2.6], opacity: [0.6, 0] }} transition={{ repeat: Infinity, duration: 1.8, ease: 'easeOut' }} />}
                <span className="size-3 rounded-full bg-white" />
              </span>
              <span className="font-display text-[22px] font-extrabold tracking-tight md:text-[26px]">Founding Circles is on</span>
              {v.updatedAt ? <span className="text-[14px] font-medium md:ml-auto">Since {dayTime(v.updatedAt)}</span> : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <div className="p-6 md:p-10">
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
            className={cn(
              'group inline-flex h-14 items-center gap-3 rounded-full text-[17px] font-bold transition-[transform,background-color] active:scale-[0.97]',
              // Starting is the thing to do; once it's on, opening is a quiet choice for later.
              on ? 'border-2 border-white/30 px-7 text-white hover:bg-white/10' : 'bg-white pl-7 pr-2 text-[#111114]',
            )}
          >
            {on ? 'Open to everyone' : 'Start Founding Circles'}
            {on ? null : (
              <span className="grid size-10 place-items-center rounded-full bg-accent text-white transition-transform group-hover:translate-x-0.5">
                <ArrowRight className="size-5" />
              </span>
            )}
          </button>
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
    </section>
  );
}

function Circles({ v }: { v: AdminLaunchView }) {
  const { total, atGoal, short } = v.circles;
  return (
    <section data-stagger>
      <div className="flex items-baseline justify-between gap-4">
        <h3 className={H}>{short.length ? 'Nearly there' : total ? `Every circle has ${CIRCLE_GOAL}` : 'The first circles land here'}</h3>
        {total ? <p className="text-[14px] text-fg-soft">{`${atGoal} of ${total} full`}</p> : null}
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-x-16 lg:grid-cols-2">
        {short.map((c) => (
          <li key={c.id} className="flex items-center gap-5 border-b border-[rgb(127_127_127/0.18)] py-4">
            <span className="w-9 shrink-0 font-display text-[34px] font-extrabold leading-none tracking-tighter tabular-nums">{c.members}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] font-semibold">{c.name ?? 'Unnamed circle'}</p>
              <p className="truncate text-[13px] text-fg-soft">{c.awaitingApproval ? 'Waiting for your approval' : `Started ${ago(c.createdAt)}`}</p>
            </div>
            <div className="hidden w-28 shrink-0 gap-1 sm:flex" role="img" aria-label={`${c.members} of ${CIRCLE_GOAL} in`}>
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
