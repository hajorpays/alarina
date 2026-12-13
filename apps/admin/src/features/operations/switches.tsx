'use client';

import { useQueryClient } from '@tanstack/react-query';
import { MessageSquareText, Pause, Play, Radio, Shuffle, ShieldCheck, Smartphone, UserPlus, type LucideIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { PausableSurface, PauseView } from '@alarina/shared';
import { useCalm } from '@/lib/appearance';
import { ago, dayTime } from '@/lib/format';
import { Switch } from '@/components/ui/controls';
import { ErrorNote, Skeleton } from '@/components/ui/data';
import { Tile } from '@/components/ui/tile';
import { Stagger } from '@/motion/stagger';
import { ConfirmSheet } from '@/components/ui/confirm';
import { useApiRequest } from '@/lib/query';
import { PAUSE_EFFECTS } from './logic';

const ICONS: Record<PausableSurface, LucideIcon> = {
  NOMINATIONS: UserPlus,
  INTRODUCTION_PROPOSALS: Shuffle,
  MATCHING_ENGINE: Radio,
  MESSAGING: MessageSquareText,
  TEXT_ALERTS: Smartphone,
};

/**
 * The incident pause switches (ADR 0020) as appliance tiles: mint while running, coral while
 * paused, a big switch in the corner. Every flip asks first and needs a recent sign-in.
 */
export function Switches({ pauses, loading, error, onRetry }: { pauses?: PauseView[]; loading: boolean; error: unknown; onRetry: () => void }) {
  const qc = useQueryClient();
  const [pending, setPending] = useState<{ surface: PausableSurface; paused: boolean } | null>(null);
  const action = useApiRequest<{ surface: PausableSurface; paused: boolean }, PauseView[]>(
    (v) => ({ method: 'PUT', path: `/admin/pauses/${v.surface}`, body: { paused: v.paused } }),
    ['/admin/pauses', '/admin/overview'],
  );

  function confirm() {
    if (!pending) return;
    action.mutate(pending, {
      onSuccess: (views) => {
        qc.setQueryData(['/admin/pauses'], views);
        toast.success(`${PAUSE_EFFECTS[pending.surface].title} ${pending.paused ? 'paused' : 'running again'}`);
        setPending(null);
      },
    });
  }

  if (error) return <ErrorNote error={error} onRetry={onRetry} />;

  return (
    <>
      {loading || !pauses ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-[196px] rounded-tile" />
          ))}
        </div>
      ) : (
        <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {pauses.map((p) => (
            <SwitchTile
              key={p.surface}
              view={p}
              onFlip={(running) => {
                action.reset();
                setPending({ surface: p.surface, paused: !running });
              }}
            />
          ))}
          <Tile className="flex flex-col justify-between gap-4">
            <ShieldCheck className="size-6 text-ok" />
            <div>
              <h3 className="text-[15px] font-semibold">Always on</h3>
              <p className="mt-1 text-[13px] text-fg-soft">
                Reports, blocking, sign-in and sign-out, data copies and account deletion can never be paused.
              </p>
            </div>
          </Tile>
        </Stagger>
      )}

      <ConfirmSheet
        open={pending !== null}
        onOpenChange={(v) => !v && !action.isPending && setPending(null)}
        title={pending ? `${pending.paused ? 'Pause' : 'Resume'} ${PAUSE_EFFECTS[pending.surface].title.toLowerCase()}?` : ''}
        effect={pending ? (pending.paused ? PAUSE_EFFECTS[pending.surface].stops : PAUSE_EFFECTS[pending.surface].resumes) : ''}
        confirmLabel={pending?.paused ? 'Pause now' : 'Resume now'}
        tone={pending?.paused ? 'danger' : 'primary'}
        busy={action.isPending}
        error={action.error}
        onConfirm={confirm}
      >
        <p className="text-[12.5px] text-fg-faint">Takes effect everywhere within 10 seconds. Recorded in the audit log.</p>
      </ConfirmSheet>
    </>
  );
}

function SwitchTile({ view, onFlip }: { view: PauseView; onFlip: (running: boolean) => void }) {
  const calm = useCalm();
  const running = !view.paused;
  const Icon = ICONS[view.surface];
  const copy = PAUSE_EFFECTS[view.surface];
  return (
    <Tile
      tone={running ? 'mint' : 'coral'}
      interactive
      onClick={() => onFlip(!running)}
      className="flex min-h-[196px] flex-col justify-between gap-4 transition-colors duration-500"
    >
      <div className="flex items-start justify-between gap-3">
        <motion.div
          animate={calm || !running ? { scale: 1 } : { scale: [1, 1.08, 1] }}
          transition={calm || !running ? { duration: 0 } : { repeat: Infinity, duration: 2.4, ease: 'easeInOut' }}
        >
          <Icon className="size-7" />
        </motion.div>
        <div className="scale-125 origin-top-right" onClick={(e) => e.stopPropagation()}>
          <Switch checked={running} onChange={onFlip} label={`${copy.title}: ${running ? 'running' : 'paused'}`} />
        </div>
      </div>
      <div>
        <div className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider opacity-70">
          {running ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={running ? 'on' : 'off'}
              initial={calm ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={calm ? undefined : { opacity: 0, y: -4 }}
            >
              {running ? 'Running' : 'Paused'}
            </motion.span>
          </AnimatePresence>
        </div>
        <h3 className="mt-1 font-display text-[20px] font-bold leading-tight tracking-tight">{copy.title}</h3>
        <p className="mt-1 text-[12.5px] leading-snug opacity-75">{running ? `Pausing: ${copy.stops}` : copy.stops}</p>
        <p className="mt-2 text-[11.5px] font-medium opacity-60" title={view.updatedAt ? dayTime(view.updatedAt) : undefined}>
          {view.updatedAt ? `${running ? 'Resumed' : 'Paused'} ${ago(view.updatedAt)}` : 'Never paused'}
        </p>
      </div>
    </Tile>
  );
}
