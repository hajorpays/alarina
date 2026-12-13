import { describe, expect, it } from 'vitest';
import type { PauseView, TrendSeries } from '@alarina/shared';
import { ApiError } from '@/lib/api';
import {
  countValue,
  errorKind,
  hypothesisLabel,
  lagosParts,
  mergeTrends,
  oldestOf,
  pauseSummary,
  queueSize,
  rateValue,
  summaryChips,
  visibleTotal,
} from './logic';

const pause = (paused: boolean): PauseView => ({ surface: 'MESSAGING', label: 'x', paused, updatedAt: null });

function series(partial: Partial<TrendSeries>): TrendSeries {
  return {
    metric: 'signups',
    range: '30d',
    bucket: 'day',
    from: '2026-12-01',
    to: '2026-12-04',
    status: 'OK',
    firstRecordDay: '2026-11-01',
    minCellSize: 5,
    points: [],
    ...partial,
  };
}

describe('queueSize', () => {
  it('is null while loading, and capped at the API limit', () => {
    expect(queueSize(undefined)).toEqual({ value: null, capped: false });
    expect(queueSize([1, 2])).toEqual({ value: 2, capped: false });
    expect(queueSize(new Array(100).fill(0))).toEqual({ value: 100, capped: true });
  });
});

describe('pauseSummary', () => {
  it('counts running and paused switches', () => {
    expect(pauseSummary([pause(false), pause(true), pause(false), pause(false)])).toEqual({
      total: 4,
      paused: 1,
      running: 3,
      share: 0.75,
      allRunning: false,
    });
  });
  it('treats no switches as all running', () => {
    expect(pauseSummary([])).toMatchObject({ share: 1, allRunning: true });
  });
});

describe('analytics metrics', () => {
  it('never turns an untracked or empty metric into zero', () => {
    expect(countValue({ status: 'NOT_TRACKED', value: null })).toBeNull();
    expect(countValue({ status: 'OK', value: 0 })).toBe(0);
    expect(rateValue({ status: 'NO_DATA', numerator: 0, denominator: 0, rate: null })).toBeNull();
    expect(rateValue({ status: 'OK', numerator: 1, denominator: 4, rate: 0.25 })).toBe(0.25);
    expect(rateValue(undefined)).toBeNull();
  });
  it('labels hypotheses', () => {
    expect(hypothesisLabel({ min: 0.7 })).toBe('70%+');
    expect(hypothesisLabel({ min: 0.35, max: 0.45 })).toBe('35–45%');
    expect(hypothesisLabel(undefined)).toBeNull();
  });
});

describe('lagosParts', () => {
  it('shows Lagos time (UTC+1) whatever the browser zone', () => {
    const p = lagosParts(new Date('2026-12-12T23:30:00Z'));
    expect(p.time).toBe('00:30');
    expect(p.date).toContain('Sunday');
    expect(p.date).toContain('13 December');
  });
});

describe('errorKind', () => {
  it('recognises sign-in-again and role refusals', () => {
    expect(errorKind(new ApiError(401, 'REAUTH_REQUIRED', 'x', {}))).toBe('reauth');
    expect(errorKind(new ApiError(403, 'FORBIDDEN', 'x', {}))).toBe('forbidden');
    expect(errorKind(new Error('boom'))).toBe('other');
  });
});

describe('mergeTrends', () => {
  it('joins series by bucket and keeps suppressed buckets as gaps', () => {
    const rows = mergeTrends([
      {
        key: 'signups',
        data: series({
          points: [
            { bucketStart: '2026-12-02', value: 7, suppressed: false },
            { bucketStart: '2026-12-01', value: null, suppressed: true },
          ],
        }),
      },
      { key: 'matches', data: series({ metric: 'matches', points: [{ bucketStart: '2026-12-02', value: 5, suppressed: false }] }) },
    ]);
    expect(rows.map((r) => r.bucketStart)).toEqual(['2026-12-01', '2026-12-02']);
    expect(rows[0]).toMatchObject({ signups: null, matches: null, label: '1 Dec' });
    expect(rows[1]).toMatchObject({ signups: 7, matches: 5 });
    expect(visibleTotal(rows, 'signups')).toBe(7);
  });

  it('shows buckets before the first record as gaps, not zeros', () => {
    const rows = mergeTrends([
      {
        key: 's',
        data: series({
          firstRecordDay: '2026-12-02',
          points: [
            { bucketStart: '2026-12-01', value: 0, suppressed: false },
            { bucketStart: '2026-12-02', value: 0, suppressed: false },
          ],
        }),
      },
    ]);
    expect(rows.map((r) => r.s)).toEqual([null, 0]);
    expect(visibleTotal([], 's')).toBeNull();
  });

  it('keeps a week bucket that contains the first record day', () => {
    const rows = mergeTrends([
      {
        key: 's',
        data: series({
          bucket: 'week',
          firstRecordDay: '2026-12-03',
          points: [
            { bucketStart: '2026-11-23', value: 0, suppressed: false },
            { bucketStart: '2026-11-30', value: 6, suppressed: false },
          ],
        }),
      },
    ]);
    expect(rows.map((r) => r.s)).toEqual([null, 6]);
  });
});

describe('summaryChips', () => {
  it('puts urgent queues first and says all clear when empty', () => {
    const chips = summaryChips({
      reports: { value: 3, capped: false },
      verifications: { value: 0, capped: false },
      help: { value: 1, capped: false },
      pauses: pauseSummary([pause(false), pause(false)]),
    });
    expect(chips.map((c) => c.text)).toEqual([
      '3 reports open',
      '1 person asking for help',
      'Verification: all caught up',
      'Pause switches: all running',
    ]);
  });
  it('shows 100+ for a capped queue and skips figures still loading', () => {
    const chips = summaryChips({ reports: { value: 100, capped: true }, help: { value: null, capped: false } });
    expect(chips).toEqual([{ key: 'reports', tone: 'bad', text: '100+ reports open' }]);
  });
  it('names paused switches', () => {
    expect(summaryChips({ pauses: pauseSummary([pause(true), pause(false)]) })[0]?.text).toBe('1 of 2 paused');
  });
});

describe('oldestOf', () => {
  it('finds who has waited longest', () => {
    const rows = [{ at: '2026-12-10T10:00:00Z' }, { at: '2026-12-01T09:00:00Z' }, { at: null }];
    expect(oldestOf(rows, (r) => r.at)).toBe('2026-12-01T09:00:00Z');
    expect(oldestOf([], (r: { at: string }) => r.at)).toBeNull();
    expect(oldestOf(undefined, (r: { at: string }) => r.at)).toBeNull();
  });
});
