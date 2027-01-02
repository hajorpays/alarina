'use client';

import { CalendarClock, Download, FileSpreadsheet, LineChart, Target } from 'lucide-react';
import { toast } from 'sonner';
import type { ReactNode } from 'react';
import { TREND_METRICS, type TrendSeries } from '@alarina/shared';
import { Tile, TileHead } from '@/components/ui/tile';
import { Button, Chip } from '@/components/ui/controls';
import { Stagger } from '@/motion/stagger';
import type { AnalyticsData } from './data';
import { buildCsv, csvFilename, heatmapCsvRows, reportCsvRows, trendCsvRows, type CsvRow } from './logic';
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
      <Stagger>
        <Tile tone="mint" className="flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-[13.5px] font-semibold">
              <FileSpreadsheet className="size-[18px]" />
              Everything on screen
            </div>
            <div className="mt-4 font-display text-[40px] font-bold leading-none tracking-tight tabular-nums">{all.length.toLocaleString('en-NG')}</div>
            <div className="mt-1 text-[12.5px] opacity-75">rows ready{hiddenCount ? `, ${hiddenCount} hidden` : ''}</div>
          </div>
          <Button variant="glass" className="mt-5 self-start" icon={<Download className="size-4" />} disabled={!all.length} onClick={() => save('analytics', all)}>
            Download all
          </Button>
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
      <Footnote always />
    </div>
  );
}
