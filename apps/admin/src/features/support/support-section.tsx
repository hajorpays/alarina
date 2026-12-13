'use client';

import { CalendarClock, FileText, Inbox, LogOut, MessageCircleReply, Timer } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import type { HelpAdminSummary, PrivacyRequestAdminView } from '@alarina/shared';
import { useApi } from '@/lib/query';
import { useCalm } from '@/lib/appearance';
import { useStaff } from '@/lib/session';
import { ago, day } from '@/lib/format';
import { Page } from '@/components/shell/page';
import { Chip } from '@/components/ui/controls';
import { CountUp, useNow } from '@/components/ui/data';
import { PillTabs, type TabOption } from '@/components/ui/tabs';
import { Tile, type TileTone } from '@/components/ui/tile';
import { Stagger } from '@/motion/stagger';
import { DataRequests, privacyListPath } from './data-requests';
import { HelpInbox, helpListPath } from './help-inbox';
import { SignOutMember } from './sign-out';
import { deadlineLabel, isOpenRequest, soonestDue } from './logic';

type Tab = 'help' | 'data' | 'signout';

export function SupportSection() {
  const calm = useCalm();
  const { has } = useStaff();
  // Roles mirror the API: admin/help is SUPPORT_AGENT, OPERATIONS_ADMIN, SUPER_ADMIN; privacy
  // requests and support sign-out are SUPPORT_AGENT and SUPER_ADMIN only.
  const canHelp = has('SUPPORT_AGENT', 'OPERATIONS_ADMIN', 'SUPER_ADMIN');
  const canAgent = has('SUPPORT_AGENT', 'SUPER_ADMIN');
  const now = useNow();

  const waiting = useApi<HelpAdminSummary[]>(canHelp ? helpListPath('OPEN') : null);
  const replied = useApi<HelpAdminSummary[]>(canHelp ? helpListPath('ANSWERED') : null);
  const privacy = useApi<PrivacyRequestAdminView[]>(canAgent ? privacyListPath('OPEN') : null);

  const waitingCount = waiting.data?.length ?? null;
  const repliedCount = replied.data?.length ?? null;
  const openThreads = waitingCount != null && repliedCount != null ? waitingCount + repliedCount : null;
  const privacyOpen = privacy.data ? privacy.data.filter(isOpenRequest).length : null;
  const nextDue = soonestDue(privacy.data, now);
  // The API lists oldest waiting first.
  const oldestWaiting = waiting.data?.[0]?.lastMessageAt;

  const options: TabOption<Tab>[] = [
    ...(canHelp ? [{ value: 'help' as const, label: 'Help inbox', icon: <Inbox className="size-3.5" />, count: waitingCount ?? undefined }] : []),
    ...(canAgent
      ? [
          { value: 'data' as const, label: 'Data requests', icon: <FileText className="size-3.5" />, count: privacyOpen ?? undefined },
          { value: 'signout' as const, label: 'Sign out a member', icon: <LogOut className="size-3.5" /> },
        ]
      : []),
  ];
  const [tab, setTab] = useState<Tab>(canHelp ? 'help' : 'data');
  const active: Tab = options.some((o) => o.value === tab) ? tab : (options[0]?.value ?? 'help');

  return (
    <Page
      title="Support"
      sub="Help from members, data requests and account sign-outs."
      chips={
        <>
          {canHelp && (
            <Chip tone="neutral">
              <CountUp value={openThreads} /> open threads
            </Chip>
          )}
          {canHelp && (
            <Chip tone={waitingCount ? 'warn' : 'ok'} dot>
              <CountUp value={waitingCount} /> unanswered
            </Chip>
          )}
          {canAgent && (
            <Chip tone={nextDue && nextDue.tone !== 'ok' ? 'bad' : privacyOpen ? 'accent' : 'ok'}>
              <CalendarClock className="size-3" />
              {privacy.isLoading ? '—' : nextDue ? `Next data request: ${deadlineLabel(nextDue).toLowerCase()}` : 'Data requests on track'}
            </Chip>
          )}
        </>
      }
    >
      <Stagger className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {canHelp && (
          <SummaryTile
            tone={waitingCount ? 'coral' : 'mint'}
            icon={<Timer className="size-5" />}
            label="Waiting on the team"
            value={waitingCount}
            hint={oldestWaiting ? `Oldest ${ago(oldestWaiting)}` : 'Everyone has an answer'}
            onClick={() => setTab('help')}
          />
        )}
        {canHelp && (
          <SummaryTile
            tone="glass"
            icon={<MessageCircleReply className="size-5" />}
            label="Replied, with members"
            value={repliedCount}
            hint="Waiting on their next message"
            onClick={() => setTab('help')}
          />
        )}
        {canAgent && (
          <SummaryTile
            tone={privacyOpen ? 'sand' : 'glass'}
            icon={<FileText className="size-5" />}
            label="Open data requests"
            value={privacyOpen}
            hint="Corrections and objections"
            onClick={() => setTab('data')}
          />
        )}
        {canAgent && (
          <SummaryTile
            tone={nextDue && nextDue.tone !== 'ok' ? 'coral' : 'sky'}
            icon={<CalendarClock className="size-5" />}
            label="Next respond-by"
            text={nextDue ? day(nextDue.due) : privacy.isLoading ? '—' : 'All on track'}
            hint={nextDue ? deadlineLabel(nextDue) : 'Nothing close to its date'}
            onClick={() => setTab('data')}
          />
        )}
      </Stagger>

      {!canAgent && (
        <p className="text-[12.5px] text-fg-faint">Data requests and member sign-outs are handled by support agents.</p>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={active}
          initial={calm ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={calm ? undefined : { opacity: 0, y: -8 }}
          transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
        >
          {active === 'help' && canHelp && <HelpInbox />}
          {active === 'data' && canAgent && <DataRequests />}
          {active === 'signout' && canAgent && <SignOutMember />}
        </motion.div>
      </AnimatePresence>

      {options.length > 1 && <PillTabs label="Support views" options={options} value={active} onChange={setTab} />}
    </Page>
  );
}

function SummaryTile({
  tone,
  icon,
  label,
  value,
  text,
  hint,
  onClick,
}: {
  tone: TileTone;
  icon: ReactNode;
  label: string;
  value?: number | null;
  text?: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <Tile
      tone={tone}
      interactive
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      className="flex min-h-[132px] flex-col justify-between"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12.5px] font-semibold opacity-80">{label}</span>
        <span className="opacity-70">{icon}</span>
      </div>
      <div>
        {text !== undefined ? (
          <span className="block font-display text-[26px] font-bold leading-none tracking-tight">{text}</span>
        ) : (
          <CountUp value={value} className="block font-display text-[38px] font-bold leading-none tracking-tight" />
        )}
        <span className="mt-1.5 block text-[12px] opacity-70">{hint}</span>
      </div>
    </Tile>
  );
}
