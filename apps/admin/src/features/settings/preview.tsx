'use client';

import { ArrowUpRight, ShieldAlert, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { Tile } from '@/components/ui/tile';
import { Button, Chip } from '@/components/ui/controls';
import { CountUp, Ring } from '@/components/ui/data';
import { PALETTES, useAppearance, useCalm } from '@/lib/appearance';
import { roundLabel, type ThemeChoice } from './logic';

const THEME_LABEL: Record<ThemeChoice, string> = { light: 'Light', dark: 'Dark', system: 'System' };

/**
 * A live mini bento. Every colour and radius is a CSS variable, so it mirrors the choices as they
 * change; a small pulse marks each change.
 */
export function Preview({ theme }: { theme: ThemeChoice }) {
  const { appearance } = useAppearance();
  const calm = useCalm();
  const palette = PALETTES.find((p) => p.id === appearance.palette)?.label ?? appearance.palette;
  const changeKey = `${theme}-${appearance.palette}-${appearance.tint}-${appearance.round}`;

  return (
    <Tile className="sticky top-20">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold">Preview</h3>
        <div className="flex flex-wrap gap-1.5">
          <Chip>{THEME_LABEL[theme]}</Chip>
          <Chip tone="accent">{palette}</Chip>
          <Chip>{appearance.tint === 'neutral' ? 'Neutral' : appearance.tint === 'cool' ? 'Cool' : 'Warm'} glass</Chip>
          <Chip>{roundLabel(appearance.round)}</Chip>
        </div>
      </div>

      <motion.div
        key={changeKey}
        initial={calm ? false : { scale: 0.985, opacity: 0.7 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 380, damping: 26 }}
        className="grid grid-cols-2 gap-3"
        aria-label="Preview of your appearance choices"
      >
        <Tile tone="coral" className="!p-4">
          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold">
            <ShieldAlert className="size-4" />
            Reports
          </div>
          <CountUp value={3} className="mt-3 block font-display text-[38px] font-bold leading-none" />
          <div className="mt-1 text-[11.5px] opacity-75">open or in review</div>
        </Tile>

        <Tile className="!p-4">
          <div className="text-[12.5px] font-semibold">Onboarding</div>
          <div className="mt-2 flex justify-center">
            <Ring value={0.72} size={86} stroke={8} label="72%" />
          </div>
        </Tile>

        <Tile tone="mint" className="!p-4">
          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold">
            <Sparkles className="size-4" />
            All clear
          </div>
          <div className="mt-3 text-[11.5px] opacity-75">A solid tile turns mint when a queue is empty.</div>
        </Tile>

        <Tile tone="sky" className="!p-4">
          <div className="text-[12.5px] font-semibold">Help</div>
          <CountUp value={2} className="mt-3 block font-display text-[30px] font-bold leading-none" />
          <ArrowUpRight className="absolute right-3 top-3 size-4 opacity-60" />
        </Tile>

        <div className="glass col-span-2 flex items-center justify-between gap-3 rounded-card p-3">
          <span className="text-[12.5px] text-fg-soft">Buttons and controls</span>
          <div className="flex gap-2">
            <Button size="sm" variant="glass" tabIndex={-1}>
              Later
            </Button>
            <Button size="sm" variant="primary" tabIndex={-1}>
              Resolve
            </Button>
          </div>
        </div>
      </motion.div>
    </Tile>
  );
}
