'use client';

import { Check, Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';
import { Tile, TileHead } from '@/components/ui/tile';
import { Button, Switch, Slider } from '@/components/ui/controls';
import { Segmented } from '@/components/ui/tabs';
import { PALETTES, useAppearance, useCalm, type Tint } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { clampRound, roundLabel, ROUND_MAX, ROUND_MIN, ROUND_STEP, themeChoice, type ThemeChoice } from './logic';
import { Preview } from './preview';

function Row({ title, hint, children, last }: { title: string; hint?: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div className={cn('flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between', !last && 'border-b border-edge')}>
      <div className="min-w-0">
        <div className="text-[14px] font-semibold">{title}</div>
        {hint && <div className="mt-0.5 text-[12.5px] text-fg-soft">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** Theme, palette, glass tint, roundness and calm motion, applied live and kept in this browser. */
export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  const { appearance, set, reset } = useAppearance();
  const calm = useCalm();

  return (
    <div className="grid gap-4 xl:grid-cols-12">
      <Tile className="xl:col-span-7">
        <TileHead title="Appearance" sub="Changes apply at once and stay in this browser." />
        <Row title="Theme" hint="Dark suits the room; System follows your computer.">
          <Segmented<ThemeChoice>
            label="Theme"
            value={themeChoice(theme)}
            onChange={setTheme}
            options={[
              { value: 'light', label: 'Light', icon: <Sun className="size-3.5" /> },
              { value: 'dark', label: 'Dark', icon: <Moon className="size-3.5" /> },
              { value: 'system', label: 'System', icon: <Monitor className="size-3.5" /> },
            ]}
          />
        </Row>

        <Row title="Palette" hint={PALETTES.find((p) => p.id === appearance.palette)?.label}>
          <div role="radiogroup" aria-label="Palette" className="flex items-center gap-2.5">
            {PALETTES.map((p) => {
              const on = p.id === appearance.palette;
              return (
                <button
                  key={p.id}
                  role="radio"
                  aria-checked={on}
                  aria-label={p.label}
                  title={p.label}
                  onClick={() => set({ palette: p.id })}
                  className="relative grid size-10 place-items-center rounded-full"
                >
                  {on && (
                    <motion.span
                      layoutId={calm ? undefined : 'palette-ring'}
                      className="absolute inset-0 rounded-full border-2 border-fg"
                      transition={{ type: 'spring', stiffness: 520, damping: 32 }}
                    />
                  )}
                  <motion.span
                    className="grid size-7 place-items-center rounded-full shadow-md"
                    style={{ background: p.swatch }}
                    animate={{ scale: on ? 1 : 0.86 }}
                    whileHover={calm ? undefined : { scale: on ? 1.06 : 0.94 }}
                    transition={calm ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 22 }}
                  >
                    {on && <Check className="size-3.5 text-white" strokeWidth={3} />}
                  </motion.span>
                </button>
              );
            })}
          </div>
        </Row>

        <Row title="Glass tint" hint="A cooler or warmer cast on the glass.">
          <Segmented<Tint>
            label="Glass tint"
            value={appearance.tint}
            onChange={(tint) => set({ tint })}
            options={[
              { value: 'neutral', label: 'Neutral' },
              { value: 'cool', label: 'Cool' },
              { value: 'warm', label: 'Warm' },
            ]}
          />
        </Row>

        <Row title="Corner roundness" hint={`${roundLabel(appearance.round)} · ${appearance.round.toFixed(2)}×`}>
          <div className="w-full sm:w-56">
            <Slider
              label="Corner roundness"
              min={ROUND_MIN}
              max={ROUND_MAX}
              step={ROUND_STEP}
              value={appearance.round}
              onChange={(v) => set({ round: clampRound(v) })}
            />
            <div className="mt-1 flex justify-between text-[11px] text-fg-faint">
              <span>Crisp</span>
              <span>Pebble</span>
            </div>
          </div>
        </Row>

        <Row title="Calm motion" hint="Fewer, gentler animations. Your computer’s reduced-motion setting is always honoured.">
          <Switch label="Calm motion" checked={appearance.calm} onChange={(v) => set({ calm: v })} />
        </Row>

        <Row title="Start fresh" hint="Dark theme, MyAlárinà palette, neutral glass." last>
          <Button
            variant="glass"
            size="sm"
            icon={<RotateCcw className="size-4" />}
            onClick={() => {
              reset();
              setTheme('dark');
              toast.success('Back to the defaults');
            }}
          >
            Reset
          </Button>
        </Row>
      </Tile>

      <div className="xl:col-span-5">
        <Preview theme={themeChoice(theme)} />
      </div>
    </div>
  );
}
