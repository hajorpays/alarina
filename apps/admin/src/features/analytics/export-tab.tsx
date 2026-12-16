'use client';

import { CalendarClock, Download, FileSpreadsheet, LineChart, ShieldCheck, Target } from 'lucide-react';
import { toast } from 'sonner';
import type { ReactNode } from 'react';
import { TREND_METRICS, type TrendSeries } from '@alarina/shared';
import { Tile, TileHead } from '@/components/ui/tile';
import { Button, Chip } from '@/components/ui/controls';
import { Stagger } from '@/motion/stagger';
import type { AnalyticsData } from './data';
import { buildCsv, CSV_COLUMNS, csvFilename, heatmapCsvRows, reportCsvRows, trendCsvRows, type CsvRow } from './logic';
import { Footnote } from './parts';

/** Saves a CSV made in the browser. A BOM keeps "MyAlárinà" readable when opened in Excel. */
function saveCsv(name: string, csv: string) {
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

interface Dataset {
  id: string;
  title: string;
  sub: string;
  icon: ReactNode;
  rows: CsvRow[] | null;
  /** Why it isn't loaded, when rows is null. */
  why: string;
}

export function ExportTab({ data }: { data: AnalyticsData }) {
  const report = data.report.data;
  const loadedTrends = TREND_METRICS.map((m) => data.trends[m].data).filter((s): s is TrendSeries => !!s);
  const heat = data.activity.data;

  const sets: Dataset[] = [
    {
      id: 'pilot-report',
      title: 'Pilot report',
      sub: 'Funnel, participation, trust, introductions and safety totals',
      icon: <Target className="size-[18px]" />,
      rows: report ? reportCsvRows(report) : null,
      why: data.canReport ? 'Still loading.' : 'Shared with analysts and super admins.',
    },
    {
      id: 'trends',
      title: 'Trends',
      sub: `${loadedTrends.length} of ${TREND_METRICS.length} series, one row per bucket`,
      icon: <LineChart className="size-[18px]" />,
      rows: loadedTrends.length ? trendCsvRows(loadedTrends) : null,
      why: data.canTrends ? 'Still loading.' : 'Shared with analysts, operations admins and super admins.',
    },
    {
      id: 'weekly-rhythm',
      title: 'Weekly rhythm',
      sub: heat ? `${heat.metric === 'signups' ? 'Sign-ups' : 'Reports'}, weekday × hour, Lagos time` : 'Weekday × hour, Lagos time',
      icon: <CalendarClock className="size-[18px]" />,
      rows: heat ? heatmapCsvRows(heat) : null,
      why: data.canTrends ? 'Open the Activity tab to load it.' : 'Shared with analysts, operations admins and super admins.',
    },
  ];
  const all = sets.flatMap((s) => s.rows ?? []);
  const hiddenCount = all.filter((r) => r.suppressed === 'yes').length;

  const save = (id: string, rows: CsvRow[]) => {
    saveCsv(csvFilename(id, new Date()), buildCsv(rows));
    toast.success('CSV saved');
  };

  return (
    <div className="flex flex-col gap-4">
      <Stagger className="grid gap-4 lg:grid-cols-3">
        <Tile tone="mint" className="flex flex-col justify-between lg:col-span-1">
          <div>
            <div className="flex items-center gap-2 text-[13.5px] font-semibold">
              <FileSpreadsheet className="size-[18px]" />
              Everything on screen
            </div>
            <div className="mt-4 font-display text-[40px] font-bold leading-none tracking-tight tabular-nums">{all.length.toLocaleString('en-NG')}</div>
            <div className="mt-1 text-[12.5px] opacity-75">aggregate rows ready{hiddenCount ? `, ${hiddenCount} hidden` : ''}</div>
          </div>
          <Button variant="glass" className="mt-5 self-start" icon={<Download className="size-4" />} disabled={!all.length} onClick={() => save('analytics', all)}>
            Download all
          </Button>
        </Tile>
        <Tile className="lg:col-span-2">
          <TileHead
            title={
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="size-[18px]" />
                What’s in the file
              </span>
            }
          />
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[13px] text-fg-soft">
            <li>Aggregates only: no ids, names or contact details.</li>
            <li>
              Hidden cells are exported empty, with <code className="text-fg">suppressed</code> set to <code className="text-fg">yes</code>.
            </li>
            <li>Untracked or not-yet-measured figures are empty, with their status (NOT_TRACKED, NO_DATA or BEFORE_DATA).</li>
            <li>Made in your browser from the numbers already loaded. Nothing new is fetched.</li>
          </ul>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {CSV_COLUMNS.map((c) => (
              <code key={c} className="rounded-pill bg-[var(--glass)] px-2 py-0.5 text-[11px] text-fg-soft">
                {c}
              </code>
            ))}
          </div>
        </Tile>
      </Stagger>

      <Stagger className="grid gap-4 md:grid-cols-3">
        {sets.map((s) => (
          <Tile key={s.id} className="flex flex-col">
            <TileHead
              title={
                <span className="inline-flex items-center gap-2">
                  {s.icon}
                  {s.title}
                </span>
              }
              right={s.rows ? <Chip tone="ok">{s.rows.length} rows</Chip> : undefined}
            />
            <p className="text-[12.5px] text-fg-soft">{s.sub}</p>
            {!s.rows && <p className="mt-2 text-[12px] text-fg-faint">{s.why}</p>}
            <Button
              variant="primary"
              size="sm"
              className="mt-4 self-start"
              icon={<Download className="size-4" />}
              disabled={!s.rows?.length}
              onClick={() => s.rows && save(s.id, s.rows)}
            >
              Download CSV
            </Button>
          </Tile>
        ))}
      </Stagger>
      <Footnote />
    </div>
  );
}
