'use client';

import type { AppealQueueItem, SafetyQueueItem } from '@alarina/shared';
import { Flag, ImageOff, Scale } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useMemo, useState } from 'react';
import { Page } from '@/components/shell/page';
import { Chip } from '@/components/ui/controls';
import { useNow } from '@/components/ui/data';
import { PillTabs } from '@/components/ui/tabs';
import { useCalm } from '@/lib/appearance';
import { useApi } from '@/lib/query';
import { APPEALS, FLAGS, REPORTS } from './api';
import { AppealsPanel } from './appeals';
import { CaseSheet } from './case-sheet';
import { FlagsPanel, type SafetyFlag } from './flags';
import { countLabel, oldestFirst, oldestWaiting, waitLabel } from './logic';
import { ReportsPanel, type ReportView } from './reports';
import { SafetySummary } from './summary';

type Tab = 'reports' | 'flags' | 'appeals';

/** Ids acted on here, hidden at once so they animate out before the refetch lands. */
function useGone() {
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const add = useCallback((id: string) => setGone((g) => new Set(g).add(id)), []);
  return [gone, add] as const;
}

export function SafetyScreen() {
  const calm = useCalm();
  const now = useNow();
  const [tab, setTab] = useState<Tab>('reports');
  const [reportView, setReportView] = useState<ReportView>('OPEN');
  const [subject, setSubject] = useState<string | null>(null);
  const [selected, setSelected] = useState<SafetyQueueItem | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [goneReports, addGoneReport] = useGone();
  const [goneFlags, addGoneFlag] = useGone();
  const [goneAppeals, addGoneAppeal] = useGone();

  // Every queue read is audited by the API, so don't refetch on each window focus.
  const quiet = { refetchOnWindowFocus: false } as const;
  const open = useApi<SafetyQueueItem[]>(REPORTS, quiet);
  const decided = useApi<SafetyQueueItem[]>(reportView === 'RESOLVED' ? `${REPORTS}?status=RESOLVED` : null, quiet);
  const flags = useApi<SafetyFlag[]>(FLAGS, quiet);
  const appeals = useApi<AppealQueueItem[]>(APPEALS, quiet);

  const openItems = useMemo(() => oldestFirst((open.data ?? []).filter((r) => !goneReports.has(r.id))), [open.data, goneReports]);
  const flagItems = useMemo(() => (flags.data ?? []).filter((f) => !goneFlags.has(f.id)), [flags.data, goneFlags]);
  const appealItems = useMemo(() => (appeals.data ?? []).filter((a) => !goneAppeals.has(a.id)), [appeals.data, goneAppeals]);

  const listed = reportView === 'OPEN' ? openItems : (decided.data ?? []);
  const shown = subject ? listed.filter((r) => r.subjectRef === subject) : listed;
  const active = reportView === 'OPEN' ? open : decided;

  const oldest = oldestWaiting([open.data ? openItems : undefined, flags.data ? flagItems : undefined, appeals.data ? appealItems.map((a) => ({ createdAt: a.appealedAt })) : undefined]);

  const openReportsFor = useCallback((ref: string) => openItems.filter((r) => r.subjectRef === ref).length, [openItems]);

  const n = (q: { data?: unknown[] }, items: unknown[]) => (q.data ? items.length : undefined);

  return (
    <Page
      title="Safety"
      sub="Reports, flagged photos and appeals. Every case you open is recorded."
      chips={
        <>
          <Chip tone={openItems.length ? 'bad' : 'ok'} dot>
            {open.data ? countLabel(openItems.length) : '—'} open {openItems.length === 1 ? 'report' : 'reports'}
          </Chip>
          <Chip tone={flagItems.length ? 'warn' : 'neutral'}>{flags.data ? countLabel(flagItems.length) : '—'} photo flags</Chip>
          <Chip tone={appealItems.length ? 'accent' : 'neutral'}>{appeals.data ? countLabel(appealItems.length) : '—'} appeals waiting</Chip>
          {oldest && <Chip>Oldest waiting {waitLabel(oldest, now)}</Chip>}
        </>
      }
    >
      <SafetySummary
        reports={open.data ? openItems : undefined}
        flags={n(flags, flagItems)}
        appeals={n(appeals, appealItems)}
        now={now}
        go={setTab}
      />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={calm ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={calm ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -8, transition: { duration: 0.18 } }}
          transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
          className="mt-2"
        >
          {tab === 'reports' && (
            <ReportsPanel
              view={reportView}
              onView={setReportView}
              items={shown}
              loading={active.isPending}
              error={active.error}
              retry={() => void active.refetch()}
              selectedId={sheetOpen ? (selected?.id ?? null) : null}
              onSelect={(r) => {
                setSelected(r);
                setSheetOpen(true);
              }}
              subject={subject}
              clearSubject={() => setSubject(null)}
            />
          )}
          {tab === 'flags' && (
            <FlagsPanel
              items={flagItems}
              loading={flags.isPending}
              error={flags.error}
              retry={() => void flags.refetch()}
              openReportsFor={openReportsFor}
              showReports={(ref) => {
                setSubject(ref);
                setReportView('OPEN');
                setTab('reports');
              }}
              onGone={addGoneFlag}
            />
          )}
          {tab === 'appeals' && (
            <AppealsPanel
              items={appealItems}
              loading={appeals.isPending}
              error={appeals.error}
              retry={() => void appeals.refetch()}
              onGone={addGoneAppeal}
            />
          )}
        </motion.div>
      </AnimatePresence>

      <PillTabs<Tab>
        label="Safety views"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'reports', label: 'Reports', icon: <Flag className="size-3.5" />, count: open.data ? openItems.length : undefined },
          { value: 'flags', label: 'Flags', icon: <ImageOff className="size-3.5" />, count: flags.data ? flagItems.length : undefined },
          { value: 'appeals', label: 'Appeals', icon: <Scale className="size-3.5" />, count: appeals.data ? appealItems.length : undefined },
        ]}
      />

      <CaseSheet item={selected} open={sheetOpen} onOpenChange={setSheetOpen} onDecided={addGoneReport} />
    </Page>
  );
}
