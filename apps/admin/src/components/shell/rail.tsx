'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Tooltip } from 'radix-ui';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useCalm } from '@/lib/appearance';
import { allowed, isActive, NAV, SETTINGS_ITEM, type NavItem } from '@/lib/nav';
import { useStaff } from '@/lib/session';
import { cn } from '@/lib/cn';
import { createStretchy } from '@/motion/stretchy';
import { Mark } from './mark';
import { NAV_ICONS } from './icons';

/**
 * The thin icon rail. One highlight serves the whole rail (Settings included), and it stretches
 * toward the item you pick: the leading edge moves first, the trailing edge catches up.
 */
export function Rail() {
  const path = usePathname();
  const { roles } = useStaff();
  const calm = useCalm();
  const calmRef = useRef(calm);
  const listRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const stretchy = useRef<ReturnType<typeof createStretchy> | null>(null);

  const items = NAV.filter((i) => allowed(i, roles));
  const all = [...items, SETTINGS_ITEM];
  const active = all.find((i) => isActive(path, i.href))?.href ?? null;

  useEffect(() => {
    calmRef.current = calm;
  }, [calm]);

  useLayoutEffect(() => {
    if (!pillRef.current) return;
    stretchy.current = createStretchy(pillRef.current, 'y', () => calmRef.current);
    return () => stretchy.current?.kill();
  }, []);

  useLayoutEffect(() => {
    const el = active ? listRef.current?.querySelector<HTMLElement>(`[data-href="${active}"]`) : null;
    stretchy.current?.moveTo(el ?? null);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, items.length]);

  useEffect(() => {
    const onResize = () => {
      const el = active ? listRef.current?.querySelector<HTMLElement>(`[data-href="${active}"]`) : null;
      stretchy.current?.moveTo(el ?? null);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [active]);

  return (
    <Tooltip.Provider delayDuration={250}>
      <nav aria-label="Sections" className="glass-strong sticky top-3 z-40 hidden h-[calc(100dvh-24px)] w-[68px] shrink-0 flex-col md:flex items-center overflow-hidden rounded-tile pt-4">
        <Link href="/" aria-label="MyAlárinà Admin" className="mb-4 shrink-0">
          <Mark size={34} />
        </Link>
        <div ref={listRef} className="relative flex min-h-0 w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto overscroll-contain pb-7 [scrollbar-width:none] [mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)] [&::-webkit-scrollbar]:hidden">
          <span
            ref={pillRef}
            aria-hidden="true"
            className="absolute left-1/2 w-11 -translate-x-1/2 rounded-[calc(16px*var(--round))] bg-accent opacity-0 shadow-[0_10px_24px_-10px_var(--accent)]"
          />
          {items.map((item) => (
            <RailLink key={item.href} item={item} active={item.href === active} />
          ))}
          <div className="mt-auto shrink-0" />
          <RailLink item={SETTINGS_ITEM} active={SETTINGS_ITEM.href === active} />
        </div>
      </nav>
    </Tooltip.Provider>
  );
}

function RailLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = NAV_ICONS[item.icon];
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <Link
          href={item.href}
          data-href={item.href}
          aria-label={item.label}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'relative z-10 grid size-11 shrink-0 place-items-center rounded-[calc(16px*var(--round))] transition-colors duration-300',
            active ? 'text-accent-fg' : 'text-fg-soft hover:bg-[var(--glass-hover)] hover:text-fg',
          )}
        >
          <Icon className="size-[20px]" strokeWidth={1.8} />
        </Link>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="right" sideOffset={12} className="glass-strong z-50 rounded-ctl px-2.5 py-1.5 text-[12px] font-semibold text-fg">
          {item.label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
