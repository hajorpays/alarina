'use client';

import { motion } from 'motion/react';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useCalm } from '@/lib/appearance';
import { Gate } from './gate';
import { Rail } from './rail';
import { TabBar } from './tab-bar';
import { TopBar } from './topbar';

/**
 * Rail on the left, top bar, and the page. A new section fades in out of a soft blur, as in the
 * reference.
 */
export function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const calm = useCalm();
  const section = '/' + (path.split('/')[1] ?? '');
  return (
    <Gate>
      {/* Phones: 16pt side margins (iOS), room for the tab bar and the home indicator. */}
      <div className="flex gap-4 px-4 pb-[calc(49px+env(safe-area-inset-bottom)+16px)] md:p-3">
        <Rail />
        <div className="flex min-w-0 flex-1 flex-col gap-2 md:gap-5 md:pb-10">
          <TopBar />
          {/* Enter-only: in the App Router an exiting page would already show the new content. */}
          <motion.main
            key={section}
            initial={calm ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
            className="min-w-0 md:px-1"
          >
            {children}
          </motion.main>
        </div>
      </div>
      <TabBar />
    </Gate>
  );
}
