'use client';

import { ArrowRight, Clock4, Compass, Filter, Network, Sparkles } from 'lucide-react';
import type { AnalyticsReport } from '@alarina/shared';
import { Tile, TileHead } from '@/components/ui/tile';
import { Chip } from '@/components/ui/controls';
import { CountUp, Ring } from '@/components/ui/data';
import { Stagger } from '@/motion/stagger';
import type { AnalyticsData } from './data';
import {
  buildFunnel,
  COMPARISON_TEXT,
  countState,
  GROUP_LABEL,
  hypothesisLabel,
  pct,
  supportingSteps,
  typeRows,
  type FunnelStep,
  type IntroGroup,
} from './logic';
import { Bar, Footnote, LoadError, RoleNote, SkeletonTile, Value } from './parts';

const STEP_COLORS = ['var(--hue-sky)', 'var(--hue-mint)', 'var(--hue-sand)', 'var(--accent)'];
const GROUP_COLOR: Record<IntroGroup, string> = { platform: 'var(--hue-sky)', friends: 'var(--hue-mint)', referral: 'var(--hue-sand)' };

export function FunnelTab({ data }: { data: AnalyticsData }) {
  if (!data.canReport) {
    return (
      <Tile>
        <RoleNote>The pilot funnel comes from the pilot report, which is shared with analysts and super admins. Trends and activity are open to you.</RoleNote>
      </Tile>
    );
  }
  const q = data.report;
  if (q.isLoading && !q.data) {
    return (
      <div className="grid gap-4 lg:grid-cols-3">
        <SkeletonTile tall className="lg:col-span-2" />
        <SkeletonTile tall />
      </div>
    );
  }
  if (q.error || !q.data) {
    return (
      <Tile>
        <LoadError error={q.error} onRetry={() => void q.refetch()} />
      </Tile>
    );
  }
  return <Funnel report={q.data} />;
}

function Funnel({ report }: { report: AnalyticsReport }) {
  const steps = buildFunnel(report);
  const ttf = report.introductions.timeToFirstIntroduction;
  return (
    <div className="flex flex-col gap-4">
      <Stagger className="grid gap-4 lg:grid-cols-3">
        <Tile className="lg:col-span-2">
          <TileHead
            title={
              <span className="inline-flex items-center gap-2">
                <Filter className="size-[18px]" />
                Pilot funnel
              </span>
            }
            sub="Each step, against its pilot hypothesis"
            right={
              <span className="inline-flex items-center gap-2 text-[11.5px] text-fg-faint">
                <span className="inline-block h-2.5 w-5 rounded-sm border-x-2 border-dashed border-fg/45 bg-fg/10" />
                hypothesis
              </span>
            }
          />
          <ol className="flex flex-col gap-5">
            {steps.map((s, i) => (
              <StepRow key={s.key} step={s} index={i} color={STEP_COLORS[i] ?? 'var(--accent)'} big />
            ))}
          </ol>
          <p className="mt-5 text-[11.5px] text-fg-faint">
            Each step counts its own group in the window, so the steps aren’t one group followed through. Pending invitations and open
            introductions aren’t counted until they’re decided.
          </p>
        </Tile>

        <Tile tone="sky" className="flex flex-col">
          <div className="flex items-center gap-2 text-[13.5px] font-semibold">
            <Clock4 className="size-[18px]" />
            Days to first introduction
          </div>
          <div className="grid flex-1 place-items-center py-4">
            <Ring
              value={ttf.status === 'OK' && ttf.medianDays != null ? Math.min(1, ttf.medianDays / 30) : 0}
              size={150}
              stroke={12}
              color="var(--tile-ink)"
              label={ttf.status === 'OK' && ttf.medianDays != null ? `${ttf.medianDays}` : '—'}
              sub={ttf.status === 'OK' ? 'median days' : 'not measured yet'}
            />
          </div>
          <p className="text-[12px] opacity-75">
            {ttf.status === 'OK'
              ? `From activating to the first introduction, for ${ttf.sample} ${ttf.sample === 1 ? 'person' : 'people'} who activated in the window. The ring fills over 30 days.`
              : 'Shows once people who activated in the window are offered an introduction.'}
          </p>
        </Tile>
      </Stagger>

      <Stagger className="grid gap-4 lg:grid-cols-3">
        <IntroPaths report={report} />
        <Tile>
          <TileHead
            title={
              <span className="inline-flex items-center gap-2">
                <Compass className="size-[18px]" />
                More rates
              </span>
            }
            sub="Matchmakers, referrals and trust"
          />
          <ol className="flex flex-col gap-4">
            {supportingSteps(report).map((s, i) => (
              <StepRow key={s.key} step={s} index={i} color={STEP_COLORS[i] ?? 'var(--accent)'} />
            ))}
          </ol>
        </Tile>
      </Stagger>

      <Footnote>
        Funnel rates aren’t suppressed (ADR 0018): their counts aren’t about a sensitive trait. The hypotheses come from the pilot plan; they’re
        hypotheses to test, not benchmarks.
      </Footnote>
    </div>
  );
}

function StepRow({ step, index, color, big }: { step: FunnelStep; index: number; color: string; big?: boolean }) {
  const goal = hypothesisLabel(step.hypothesis);
  const waiting = step.status !== 'OK';
  return (
    <li>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <div className={big ? 'text-[14px] font-semibold' : 'text-[13px] font-semibold'}>{step.label}</div>
          <div className="flex items-center gap-1 text-[11.5px] text-fg-faint">
            {step.from}
            <ArrowRight className="size-3" />
            {step.to}
            {step.denominator != null && step.denominator > 0 && (
              <span className="ml-1 tabular-nums">
                · {step.numerator?.toLocaleString('en-NG')} of {step.denominator.toLocaleString('en-NG')}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {goal && <span className="text-[11.5px] text-fg-faint">hypothesis {goal}</span>}
          <span className={big ? 'font-display text-[24px] font-bold tabular-nums' : 'text-[16px] font-bold tabular-nums'}>
            {step.rate == null ? '—' : <CountUp value={Math.round(step.rate * 100)} format={(n) => `${n}%`} />}
          </span>
        </div>
      </div>
      <Bar share={step.rate ?? 0} color={color} band={step.hypothesis} delay={index * 0.12} height={big ? 14 : 8} label={`${step.label}: ${pct(step.rate)}`} />
      <div className="mt-1.5 min-h-[18px] text-[11.5px]">
        {waiting ? (
          <span className="text-fg-faint">{step.status === 'NOT_TRACKED' ? 'Not measured yet.' : 'Waiting for the first answers in this window.'}</span>
        ) : step.comparison ? (
          <Chip tone={step.comparison === 'below' ? 'warn' : 'ok'} className="!h-5 !px-2 !text-[10.5px]">
            {COMPARISON_TEXT[step.comparison]}
          </Chip>
        ) : null}
      </div>
    </li>
  );
}

function IntroPaths({ report }: { report: AnalyticsReport }) {
  const rows = typeRows(report);
  const max = Math.max(0, ...rows.map((r) => r.offered ?? 0));
  const groups = (['platform', 'friends', 'referral'] as IntroGroup[]).filter((g) => rows.some((r) => r.group === g));
  const cand = countState(report.introductions.platformCandidatesGenerated);
  const across = countState(report.introductions.platformCandidatesAcrossNetworks);
  return (
    <Tile className="lg:col-span-2">
      <TileHead
        title={
          <span className="inline-flex items-center gap-2">
            <Network className="size-[18px]" />
            How introductions came about
          </span>
        }
        sub="Offered in the window, and how often both said yes, by path"
      />
      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="rounded-card bg-[var(--glass)] p-3">
          <div className="flex items-center gap-1.5 text-[12px] text-fg-soft">
            <Sparkles className="size-3.5" />
            Platform candidates found
          </div>
          <Value state={cand.state} value={cand.value} className="mt-1 block font-display text-[26px] font-bold" />
        </div>
        <div className="rounded-card bg-[var(--glass)] p-3">
          <div className="text-[12px] text-fg-soft">…across unrelated networks</div>
          <Value state={across.state} value={across.value} className="mt-1 block font-display text-[26px] font-bold" />
        </div>
      </div>
      <div className="flex flex-col gap-4">
        {groups.map((g) => (
          <div key={g}>
            <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-wide text-fg-faint">{GROUP_LABEL[g]}</div>
            <div className="flex flex-col gap-2.5">
              {rows
                .filter((r) => r.group === g)
                .map((r, i) => (
                  <div key={r.type} className="grid grid-cols-[minmax(0,96px)_1fr_44px_64px] items-center gap-2 sm:grid-cols-[minmax(0,160px)_1fr_56px_92px] sm:gap-3 text-[13px]">
                    <span className="truncate text-fg-soft" title={r.label}>
                      {r.label}
                    </span>
                    <Bar share={r.offered != null && max ? r.offered / max : 0} color={GROUP_COLOR[g]} delay={i * 0.06} label={`${r.label} offered`} />
                    <span className="text-right font-semibold tabular-nums">
                      <Value state={r.offeredState} value={r.offered} />
                    </span>
                    <span className="text-right text-[12px] tabular-nums text-fg-soft" title={r.decided ? `${r.decided} decided` : undefined}>
                      {r.approval == null ? '— yes' : `${pct(r.approval)} yes`}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[11.5px] text-fg-faint">“yes” is the share of decided introductions where both approved. “—” means none decided yet.</p>
    </Tile>
  );
}
