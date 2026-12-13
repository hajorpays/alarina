'use client';

import { ChevronRight, Ellipsis } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { allowed, isActive, NAV, SETTINGS_ITEM, type NavItem } from '@/lib/nav';
import { useStaff } from '@/lib/session';
import { Sheet } from '@/components/ui/sheet';
import { NAV_ICONS } from './icons';

/** iOS shows at most five tabs; the fifth becomes "More" when there are others. */
const DIRECT = 4;

/**
 * Phones only: the iOS tab bar (HIG). Translucent bar material over the content, a hairline on
 * top, icons with short labels, tinted with the accent when selected, clear of the home
 * indicator. Sections that don't fit, and Settings, live under More.
 */
export function TabBar() {
  const path = usePathname();
  const { roles } = useStaff();
  const calm = useCalm();
  const [more, setMore] = useState(false);

  const items = NAV.filter((i) => allowed(i, roles));
  const direct = items.slice(0, DIRECT);
  const rest = [...items.slice(DIRECT), SETTINGS_ITEM];
  const moreActive = rest.some((i) => isActive(path, i.href));

  return (
    <>
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-40 border-t-[0.5px] border-[var(--ios-separator)] bg-[var(--ios-bar)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150 md:hidden"
      >
        <ul className="flex h-[49px] items-stretch">
          {direct.map((item) => (
            <li key={item.href} className="flex-1">
              <TabLink item={item} active={isActive(path, item.href)} calm={calm} />
            </li>
          ))}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setMore(true)}
              aria-current={moreActive ? 'page' : undefined}
              className={cn('flex h-full w-full flex-col items-center justify-start gap-[3px] pt-[6px]', moreActive ? 'text-accent' : 'text-[var(--ios-gray)]')}
            >
              <TabIcon active={moreActive} calm={calm}>
                <Ellipsis className="size-[25px]" strokeWidth={moreActive ? 2.4 : 2} />
              </TabIcon>
              <span className="text-[10px] font-medium leading-none tracking-[0.01em]">More</span>
            </button>
          </li>
        </ul>
      </nav>

      <Sheet open={more} onOpenChange={setMore} title="More">
        {/* iOS inset grouped list. */}
        <ul className="overflow-hidden rounded-[10px] bg-[var(--ios-grouped)]">
          {rest.map((item, i) => {
            const Icon = NAV_ICONS[item.icon];
            const active = isActive(path, item.href);
            return (
              <li key={item.href}>
                <Link href={item.href} onClick={() => setMore(false)} className="flex min-h-[44px] items-center gap-3 pl-4 active:bg-[var(--ios-fill)]">
                  <Icon className={cn('size-[22px] shrink-0', active ? 'text-accent' : 'text-fg-soft')} strokeWidth={1.8} />
                  <span
                    className={cn(
                      'flex min-h-[44px] flex-1 items-center justify-between pr-4 text-[17px]',
                      i > 0 && 'border-t-[0.5px] border-[var(--ios-separator)]',
                      active && 'font-semibold text-accent',
                    )}
                  >
                    {item.label}
                    <ChevronRight className="size-[18px] text-[var(--ios-gray)] opacity-60" strokeWidth={2.4} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}

function TabLink({ item, active, calm }: { item: NavItem; active: boolean; calm: boolean }) {
  const Icon = NAV_ICONS[item.icon];
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={cn('flex h-full flex-col items-center justify-start gap-[3px] pt-[6px]', active ? 'text-accent' : 'text-[var(--ios-gray)]')}
    >
      <TabIcon active={active} calm={calm}>
        <Icon className="size-[25px]" strokeWidth={active ? 2.2 : 1.8} />
      </TabIcon>
      <span className="max-w-full truncate px-0.5 text-[10px] font-medium leading-none tracking-[0.01em]">{item.label}</span>
    </Link>
  );
}

/** The selected icon gives a small bounce, like SF Symbols' bounce effect. */
function TabIcon({ active, calm, children }: { active: boolean; calm: boolean; children: React.ReactNode }) {
  return (
    <motion.span
      initial={false}
      animate={active && !calm ? { scale: [1, 0.82, 1.08, 1] } : { scale: 1 }}
      transition={{ duration: 0.42, ease: 'easeOut' }}
      className="grid h-[26px] place-items-center"
    >
      {children}
    </motion.span>
  );
}
