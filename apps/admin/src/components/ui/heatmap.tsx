'use client';

import { motion } from 'motion/react';
import { Fragment } from 'react';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Week × hour grid (the reference's schedule grid). `grid[day][hour]`; `null` = suppressed cell,
 * shown hatched. Cells fade in row by row.
 */
export function Heatmap({ grid, label, color = 'var(--accent)' }: { grid: (number | null)[][]; label: string; color?: string }) {
  const calm = useCalm();
  const max = Math.max(1, ...grid.flat().map((v) => v ?? 0));
  return (
    <div role="img" aria-label={label} className="grid grid-cols-[auto_repeat(24,minmax(0,1fr))] gap-[3px] text-[10px] text-fg-faint">
      <span />
      {Array.from({ length: 24 }, (_, h) => (
        <span key={h} className="text-center">
          {h % 6 === 0 ? `${h}` : ''}
        </span>
      ))}
      {grid.map((row, d) => (
        <Fragment key={d}>
          <span className="pr-2 leading-[18px]">{DAYS[d]}</span>
          {row.map((v, h) => {
            // The cell's shade is its opacity, so animate to that shade, not to 1.
            const shade = v == null ? 1 : 0.12 + 0.88 * (v / max);
            return (
              <motion.span
                key={h}
                title={`${DAYS[d]} ${h}:00 — ${v == null ? 'hidden (small number)' : v}`}
                initial={calm ? false : { opacity: 0, scale: 0.6 }}
                animate={{ opacity: shade, scale: 1 }}
                transition={{ delay: calm ? 0 : d * 0.05 + h * 0.008, duration: 0.3 }}
                className={cn('h-[18px] rounded-[4px]', v == null && 'bg-[repeating-linear-gradient(45deg,rgb(127_127_127/0.25)_0_3px,transparent_3px_6px)]')}
                style={v == null ? undefined : { background: color }}
              />
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}
