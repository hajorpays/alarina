'use client';

import { motion, type HTMLMotionProps } from 'motion/react';
import type { ReactNode } from 'react';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';

export type TileTone = 'glass' | 'mint' | 'coral' | 'sand' | 'sky' | 'ink' | 'accent';

const TONE: Record<TileTone, string> = {
  glass: 'glass text-fg',
  mint: 'tile-solid bg-tile-mint',
  coral: 'tile-solid bg-tile-coral',
  sand: 'tile-solid bg-tile-sand',
  sky: 'tile-solid bg-tile-sky',
  ink: 'bg-tile-ink text-white shadow-[var(--shadow)]',
  accent: 'bg-accent text-accent-fg shadow-[var(--shadow)]',
};

interface TileProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  tone?: TileTone;
  /** Lifts and brightens on hover; set for tiles that open something. */
  interactive?: boolean;
  /** Shared-layout id: a tile and its expanded panel with the same id morph into each other. */
  layoutId?: string;
  children: ReactNode;
}

/** A bento tile: smoky glass, or a solid colour block that stands out. */
export function Tile({ tone = 'glass', interactive, layoutId, className, children, ...rest }: TileProps) {
  const calm = useCalm();
  return (
    <motion.div
      data-stagger
      layoutId={calm ? undefined : layoutId}
      whileHover={interactive && !calm ? { y: -3, scale: 1.012 } : undefined}
      whileTap={interactive && !calm ? { scale: 0.985 } : undefined}
      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      className={cn(
        // contain: paint keeps a tile's repaints (hover, counting numbers) inside the tile.
        'relative overflow-hidden rounded-tile p-5 [contain:paint]',
        TONE[tone],
        interactive && 'cursor-pointer',
        className,
      )}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/** Tile heading row: a small title, an optional subtitle, and something on the right. */
export function TileHead({ title, sub, right, className }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-3 flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <h3 className="truncate text-[15px] font-semibold leading-tight">{title}</h3>
        {sub && <p className="mt-0.5 truncate text-[12.5px] opacity-70">{sub}</p>}
      </div>
      {right}
    </div>
  );
}
