'use client';

import { Clock3, Hourglass, Radio, Sparkles, Users, UserCheck, Zap } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { PauseView } from '@alarina/shared';
import { useCalm } from '@/lib/appearance';
import { useApiAction } from '@/lib/query';
import { Button, Chip } from '@/components/ui/controls';
import { CountUp } from '@/components/ui/data';
import { Tile, TileHead } from '@/components/ui/tile';
import { Stagger } from '@/motion/stagger';
import { ConfirmSheet } from '@/components/ui/confirm';
import { runHeadline, type MatchingRunResult } from './logic';

const FIGURES: { key: keyof Omit<MatchingRunResult, 'ran' | 'reason'>; label: string; hint: string; icon: typeof Users }[] = [
  { key: 'expired', label: 'Expired', hint: 'Introductions past their deadline, closed quietly', icon: Hourglass },
  { key: 'activated', label: 'Opened', hint: 'Queued introductions whose people are ready', icon: UserCheck },
  { key: 'evaluated', label: 'Looked at', hint: 'People in the matching pool', icon: Users },
  { key: 'eligible', label: 'Fit every rule', hint: 'Pairs that passed every hard rule', icon: Sparkles },
  { key: 'proposed', label: 'Suggested', hint: 'New pairs, each asked on their own', icon: Zap },
];

/** Run the matching engine now (normally scheduled), and show what the API says it did. */
export function MatchingRun({ pauses }: { pauses?: PauseView[] }) {
  const calm = useCalm();
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<{ at: number; r: MatchingRunResult } | null>(null);
  const run = useApiAction<void, MatchingRunResult>('POST', '/admin/matching/run', ['/admin/introductions', '/admin/overview']);
  const discoveryPaused = pauses?.find((p) => p.surface === 'MATCHING_ENGINE')?.paused ?? false;

  function confirm() {
    run.mutate(undefined, {
      onSuccess: (r) => {
        setResult({ at: Date.now(), r });
        setAsking(false);
        toast.success('Matching run complete');
      },
    });
  }

  return (
    <Stagger className="grid gap-4 lg:grid-cols-3">
      <Tile tone="ink" className="flex min-h-[260px] flex-col justify-between gap-6 lg:col-span-2">
        <motion.div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-accent/30 blur-3xl"
          animate={calm ? undefined : { scale: run.isPending ? [1, 1.25, 1] : [1, 1.08, 1], opacity: [0.5, 0.8, 0.5] }}
          transition={calm ? undefined : { repeat: Infinity, duration: run.isPending ? 1.2 : 4, ease: 'easeInOut' }}
        />
        <div className="relative flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-white/60">
              <Radio className="size-4" /> Matching engine
            </div>
            <h2 className="mt-2 font-display text-[30px] font-bold leading-tight tracking-tight">Run it now</h2>
            <p className="mt-1 max-w-md text-[13.5px] text-white/70">
              It runs on a schedule. Run it now to tidy up deadlines and look for new pairs straight away.
            </p>
          </div>
          {discoveryPaused ? <Chip tone="bad">Discovery paused</Chip> : <Chip tone="ok">Discovery on</Chip>}
        </div>
        <div className="relative flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            icon={<Zap className="size-4" />}
            busy={run.isPending}
            onClick={() => {
              run.reset();
              setAsking(true);
            }}
          >
            Run matching
          </Button>
          {result && (
            <span className="text-[13px] text-white/75" aria-live="polite">
              {runHeadline(result.r)}
            </span>
          )}
        </div>
      </Tile>

      <Tile className="flex flex-col gap-3">
        <TileHead title="Always respected" />
        <ul className="flex flex-col gap-2 text-[13px] text-fg-soft">
          <li>Only people who opted in are considered.</li>
          <li>Every hard rule runs before anything is suggested.</li>
          <li>Each person still says yes on their own. Nobody sees a score.</li>
        </ul>
      </Tile>

      {FIGURES.map((f, i) => (
        <Tile key={f.key} tone={f.key === 'proposed' && result?.r.proposed ? 'mint' : 'glass'} className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-medium opacity-75">{f.label}</span>
            <f.icon className="size-4 opacity-60" />
          </div>
          <CountUp
            key={result ? `${result.at}-${i}` : `none-${i}`}
            value={result ? result.r[f.key] : null}
            className="block font-display text-[40px] font-bold leading-none tracking-tight"
          />
          <span className="text-[12px] opacity-65">{f.hint}</span>
        </Tile>
      ))}
      {!result && (
        <Tile className="flex items-center gap-3 text-[13px] text-fg-soft">
          <Clock3 className="size-5 shrink-0 text-accent" />
          Figures from your run show here.
        </Tile>
      )}

      <ConfirmSheet
        open={asking}
        onOpenChange={(v) => !run.isPending && setAsking(v)}
        title="Run matching now?"
        effect="This closes introductions past their deadline, opens queued ones whose people are ready, and looks for new pairs if discovery is on."
        confirmLabel="Run now"
        busy={run.isPending}
        error={run.error}
        onConfirm={confirm}
      >
        <p className="text-[12.5px] text-fg-faint">
          {discoveryPaused ? 'Discovery is paused, so only the tidy-up will run. ' : ''}Recorded in the audit log.
        </p>
      </ConfirmSheet>
    </Stagger>
  );
}
