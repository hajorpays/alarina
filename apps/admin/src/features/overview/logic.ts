import type { CountMetric, PauseView, RateMetric, TrendSeries } from '@alarina/shared';
import { ApiError } from '@/lib/api';

/** Every staff queue endpoint returns at most this many rows. */
export const QUEUE_CAP = 100;

/** The size of a queue list; `capped` when the API's limit was reached (show "100+"). */
export function queueSize(list: readonly unknown[] | undefined): { value: number | null; capped: boolean } {
  if (!list) return { value: null, capped: false };
  return { value: list.length, capped: list.length >= QUEUE_CAP };
}

export interface PauseSummary {
  total: number;
  paused: number;
  running: number;
  /** Share running, 0–1 (1 when there are no switches at all). */
  share: number;
  allRunning: boolean;
}

export function pauseSummary(pauses: readonly PauseView[]): PauseSummary {
  const total = pauses.length;
  const paused = pauses.filter((p) => p.paused).length;
  const running = total - paused;
  return { total, paused, running, share: total ? running / total : 1, allRunning: paused === 0 };
}

/** A count from the analytics report, only when it was actually measured. */
export function countValue(m: CountMetric | undefined): number | null {
  return m && m.status === 'OK' ? m.value : null;
}

/** A 0–1 rate from the analytics report, only when it was actually measured. */
export function rateValue(m: RateMetric | undefined): number | null {
  return m && m.status === 'OK' && m.rate != null ? m.rate : null;
}

/** "70%+" or "35–45%", from a §6.14 pilot hypothesis. */
export function hypothesisLabel(h: RateMetric['hypothesis']): string | null {
  if (!h) return null;
  const pct = (n: number) => Math.round(n * 100);
  return h.max != null ? `${pct(h.min)}–${pct(h.max)}%` : `${pct(h.min)}%+`;
}

/** The time and date in Lagos, whatever the browser's own zone. */
export function lagosParts(now: Date): { time: string; date: string; seconds: number } {
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Lagos' }).format(now);
  const date = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' }).format(now);
  return { time, date, seconds: now.getUTCSeconds() };
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-NG')} ${n === 1 ? one : many}`;
}

/** How to explain a failed call: sign in again, not part of the role, or a plain error. */
export function errorKind(e: unknown): 'reauth' | 'forbidden' | 'other' {
  if (e instanceof ApiError) {
    if (e.code === 'REAUTH_REQUIRED') return 'reauth';
    if (e.status === 403) return 'forbidden';
  }
  return 'other';
}

export type TrendRow = { label: string; bucketStart: string } & Record<string, number | null | string>;

function bucketLabel(bucketStart: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${bucketStart}T00:00:00Z`));
}

/**
 * Joins several trend series into chart rows keyed by bucket. Suppressed buckets and buckets
 * before the first record of that kind become `null` (a gap), never a zero.
 */
export function mergeTrends(series: readonly { key: string; data: TrendSeries | undefined }[]): TrendRow[] {
  const rows = new Map<string, TrendRow>();
  for (const { key, data } of series) {
    if (!data) continue;
    for (const p of data.points) {
      const row = rows.get(p.bucketStart) ?? ({ label: bucketLabel(p.bucketStart), bucketStart: p.bucketStart } as TrendRow);
      // A bucket that ends on or before the first record day is "before we had data". A week
      // bucket that contains the first record day still counts.
      const first = data.firstRecordDay?.slice(0, 10);
      const beforeData = first == null || addDays(p.bucketStart, data.bucket === 'week' ? 7 : 1) <= first;
      row[key] = p.suppressed || p.value == null || beforeData ? null : p.value;
      rows.set(p.bucketStart, row);
    }
  }
  const keys = series.map((s) => s.key);
  return [...rows.values()]
    .sort((a, b) => (a.bucketStart < b.bucketStart ? -1 : 1))
    .map((r) => {
      for (const k of keys) if (!(k in r)) r[k] = null;
      return r;
    });
}

function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Sum of the visible (unsuppressed) values of one key across rows; null when none are visible. */
export function visibleTotal(rows: readonly TrendRow[], key: string): number | null {
  let total: number | null = null;
  for (const r of rows) {
    const v = r[key];
    if (typeof v === 'number') total = (total ?? 0) + v;
  }
  return total;
}

export type ChipTone = 'ok' | 'warn' | 'bad' | 'accent' | 'neutral';
export interface SummaryChip {
  key: string;
  tone: ChipTone;
  text: string;
}

export interface ChipInput {
  reports?: { value: number | null; capped: boolean };
  flags?: { value: number | null; capped: boolean };
  appeals?: { value: number | null; capped: boolean };
  verifications?: { value: number | null; capped: boolean };
  help?: { value: number | null; capped: boolean };
  privacy?: { value: number | null; capped: boolean };
  pauses?: PauseSummary;
}

function n(q: { value: number | null; capped: boolean }): string {
  return q.capped ? `${QUEUE_CAP}+` : (q.value ?? 0).toLocaleString('en-NG');
}

/** The summary chips under the title, most urgent first. Only for figures that loaded. */
export function summaryChips(i: ChipInput): SummaryChip[] {
  const out: SummaryChip[] = [];
  const queue = (key: string, q: ChipInput['reports'], busy: (count: string, one: boolean) => string, clear: string, tone: ChipTone) => {
    if (!q || q.value == null) return;
    out.push(q.value > 0 ? { key, tone, text: busy(n(q), q.value === 1 && !q.capped) } : { key, tone: 'ok', text: clear });
  };
  queue('reports', i.reports, (c, one) => `${c} ${one ? 'report' : 'reports'} open`, 'Reports: all clear', 'bad');
  queue('flags', i.flags, (c, one) => `${c} ${one ? 'flag' : 'flags'} to check`, 'Flags: all clear', 'bad');
  queue('appeals', i.appeals, (c, one) => `${c} ${one ? 'appeal' : 'appeals'} waiting`, 'Appeals: all heard', 'warn');
  queue('verifications', i.verifications, (c) => `${c} to verify`, 'Verification: all caught up', 'warn');
  queue('help', i.help, (c, one) => `${c} ${one ? 'person' : 'people'} asking for help`, 'Help: all answered', 'accent');
  queue('privacy', i.privacy, (c, one) => `${c} privacy ${one ? 'request' : 'requests'}`, 'Privacy requests: all done', 'accent');
  if (i.pauses && i.pauses.total > 0) {
    out.push(
      i.pauses.allRunning
        ? { key: 'pauses', tone: 'ok', text: 'Pause switches: all running' }
        : { key: 'pauses', tone: 'warn', text: `${i.pauses.paused} of ${i.pauses.total} paused` },
    );
  }
  const rank: Record<ChipTone, number> = { bad: 0, warn: 1, accent: 2, neutral: 3, ok: 4 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

/** The earliest timestamp in a queue (who has waited longest), or null for an empty queue. */
export function oldestOf<T>(list: readonly T[] | undefined, pick: (row: T) => string | null | undefined): string | null {
  let min: string | null = null;
  let minMs = Infinity;
  for (const row of list ?? []) {
    const iso = pick(row);
    if (!iso) continue;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms) && ms < minMs) {
      minMs = ms;
      min = iso;
    }
  }
  return min;
}
