'use client';

import { Palette, UserRound } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Page } from '@/components/shell/page';
import { PillTabs } from '@/components/ui/tabs';
import { Stagger } from '@/motion/stagger';
import { useCalm } from '@/lib/appearance';
import { AccountSettings } from './account';
import { AppearanceSettings } from './appearance';

type View = 'appearance' | 'account';

export function Settings() {
  const [view, setView] = useState<View>('appearance');
  const calm = useCalm();
  return (
    <Page title="Settings" sub={view === 'appearance' ? 'Make the dashboard feel like yours.' : 'Who’s signed in, and how it’s kept safe.'}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view}
          initial={calm ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={calm ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -6 }}
          transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <Stagger>{view === 'appearance' ? <AppearanceSettings /> : <AccountSettings />}</Stagger>
        </motion.div>
      </AnimatePresence>
      <PillTabs<View>
        label="Settings views"
        value={view}
        onChange={setView}
        options={[
          { value: 'appearance', label: 'Appearance', icon: <Palette className="size-3.5" /> },
          { value: 'account', label: 'Account', icon: <UserRound className="size-3.5" /> },
        ]}
      />
    </Page>
  );
}
