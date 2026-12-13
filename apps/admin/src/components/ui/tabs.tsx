'use client';

import { motion } from 'motion/react';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface TabOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  count?: number;
}

/**
 * Segmented switch (Day / Week / Month): the highlight slides between options with a spring.
 * On phones it is the iOS segmented control: a grey track, a raised thumb, label-coloured text.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  className,
  label,
}: {
  options: readonly TabOption<T>[];
  value: T;
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
  className?: string;
  label: string;
}) {
  const id = useId();
  return (
    <div role="tablist" aria-label={label} className={cn(
        'glass inline-flex max-w-full overflow-x-auto rounded-pill p-1 [scrollbar-width:none]',
        'max-md:rounded-[9px] max-md:border-0 max-md:p-[2px] max-md:shadow-none max-md:backdrop-blur-none',
        className,
        'max-md:!bg-[var(--ios-fill)]',
      )}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill font-semibold transition-colors',
              size === 'sm' ? 'h-7 px-3 text-[12px]' : 'h-8 px-3.5 text-[13px]',
              active ? 'text-accent-fg' : 'text-fg-soft hover:text-fg',
              'max-md:h-[28px] max-md:min-w-fit max-md:flex-1 max-md:justify-center max-md:rounded-[7px] max-md:px-3 max-md:text-[13px] max-md:text-fg',
              active ? 'max-md:font-semibold' : 'max-md:font-medium',
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-pill bg-accent max-md:rounded-[7px] max-md:border-[0.5px] max-md:border-black/5 max-md:bg-[var(--ios-thumb)] max-md:shadow-[0_3px_8px_rgb(0_0_0/0.12),0_3px_1px_rgb(0_0_0/0.04)]"
                transition={{ type: 'spring', stiffness: 500, damping: 36 }}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {o.icon}
              {o.label}
              {o.count !== undefined && (
                <span className={cn('rounded-pill px-1.5 text-[10.5px] max-md:bg-[var(--ios-fill)]', active ? 'bg-black/15' : 'bg-[var(--glass)]')}>{o.count}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The floating pill tab bar at the bottom of a section (Overview / By device / Bills / +), as in
 * the reference. Sub-views of a section; sticky to the bottom of the viewport. On phones it is a
 * full-width iOS segmented control under the large title, pinned below the navigation bar (the
 * bottom edge belongs to the tab bar).
 */
export function PillTabs<T extends string>(props: {
  options: readonly TabOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  action?: ReactNode;
}) {
  return (
    <div className="pointer-events-none sticky bottom-5 z-30 mt-6 flex justify-center max-md:-order-1 max-md:top-[calc(env(safe-area-inset-top)+50px)] max-md:bottom-auto max-md:mt-0">
      <div className="glass-strong pointer-events-auto flex max-w-[calc(100vw-24px)] items-center gap-1 overflow-x-auto rounded-pill p-1.5 [scrollbar-width:none] max-md:w-full max-md:max-w-none max-md:rounded-[11px] max-md:border-0 max-md:bg-[var(--ios-bar)] max-md:p-0 max-md:shadow-none max-md:backdrop-blur-xl">
        <Segmented {...props} className="!border-0 !bg-transparent !shadow-none !backdrop-blur-none max-md:flex max-md:w-full" />
        {props.action}
      </div>
    </div>
  );
}
