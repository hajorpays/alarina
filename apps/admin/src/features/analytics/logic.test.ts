import { describe, expect, it } from 'vitest';
import type { ActivityHeatmap, AnalyticsReport, RateMetric, TrendSeries } from '@alarina/shared';
import {
  breakdownRows,
  buildCsv,
  buildFunnel,
  compareToHypothesis,
  countState,
  csvCell,
  deltaText,
  heatmapCsvRows,
  heatmapSummary,
  hypothesisLabel,
  mergeTrends,
  pct,
  pointState,
  reportCsvRows,
  reportPath,
  reportWindow,
  summarise,
  trendCsvRows,
  typeRows,
} from './logic';

const ok = (value: number) => ({ status: 'OK' as const, value });
const rate = (n: number, d: number, hypothesis?: RateMetric['hypothesis']): RateMetric =>
  d > 0 ? { status: 'OK', numerator: n, denominator: d, rate: n / d, hypothesis } : { status: 'NO_DATA', numerator: n, denominator: d, rate: null, hypothesis };

function report(): AnalyticsReport {
  return {
    window: { from: '2026-11-13T00:00:00.000Z', to: '2026-12-13T00:00:00.000Z' },
    generatedAt: '2026-12-12T10:00:00.000Z',
    acquisition: {
      matchmakersRecruited: ok(12),
      repeatMatchmakers: rate(3, 10, { min: 0.3 }),
      nominations: ok(40),
      invitationAcceptance: rate(8, 20, { min: 0.35, max: 0.45 }),
      networkReferrals: ok(0),
      referralAcceptance: rate(0, 0),
      marketingSpend: { status: 'NOT_TRACKED', value: null },
      acquisitionCost: { status: 'NOT_TRACKED', value: null },
    },
    participation: {
      onboardingCompletionAfterAcceptance: rate(5, 10, { min: 0.7 }),
      activeEligibleParticipants: ok(30),
      byAgeBand: {
        suppressed: true,
        cells: [
          { key: '26-30', label: '26-30', count: 12 },
          { key: '31-35', label: '31-35', count: null },
          { key: '36-40', label: '36-40', count: 0 },
          { key: '41+', label: '41+', count: null },
        ],
      },
      byState: { suppressed: false, cells: [{ key: 'LA', label: 'Lagos', count: 30 }] },
      byIntention: { suppressed: false, cells: [{ key: 'SERIOUS', label: 'Serious, relationship', count: 30 }] },
    },
    trust: {
      verificationsStarted: ok(9),
      verificationCompletion: rate(6, 9),
      recommendationsSubmitted: ok(4),
      recommendationAcceptance: rate(2, 4),
    },
    introductions: {
      participantsOffered: rate(18, 30, { min: 0.5 }),
      platformCandidatesGenerated: ok(25),
      platformCandidatesAcrossNetworks: ok(20),
      byType: [
        { type: 'DIRECT_INTRODUCTION', label: 'Your introduction', offered: ok(6), mutualApproval: rate(2, 5) },
        { type: 'PLATFORM_DISCOVERED', label: 'Suggested by MyAlárinà', offered: ok(10), mutualApproval: rate(1, 8) },
        { type: 'NETWORK_REFERRAL', label: 'Referral', offered: ok(0), mutualApproval: rate(0, 0) },
      ],
      mutualApprovalOverall: rate(3, 13, { min: 0.2, max: 0.3 }),
      timeToFirstIntroduction: { status: 'OK', medianDays: 4.5, sample: 7 },
      conversationsOpened: ok(3),
    },
    safety: {
      reports: ok(2),
      reportsByCategory: { suppressed: true, cells: [{ key: 'HARASSMENT', label: 'Harassment', count: null }] },
      safetyActions: ok(0),
      userFeedback: ok(6),
      feedbackByRating: { suppressed: false, cells: [{ key: '5', label: '5', count: 6 }] },
    },
  };
}

function series(values: (number | null)[], over: Partial<TrendSeries> = {}): TrendSeries {
  const start = Date.parse('2026-12-01T00:00:00Z');
  return {
    metric: 'signups',
    range: '7d',
    bucket: 'day',
    from: '2026-12-01T00:00:00.000Z',
    to: new Date(start + values.length * 86_400_000).toISOString(),
    status: values.some((v) => v == null || v > 0) ? 'OK' : 'NO_DATA',
    firstRecordDay: '2026-11-01',
    minCellSize: 5,
    points: values.map((v, i) => ({
      bucketStart: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
      value: v,
      suppressed: v == null,
    })),
    ...over,
  };
}

describe('report window', () => {
  it('covers the same whole UTC days as the trends range, to inclusive', () => {
    const now = new Date('2026-12-12T23:30:00Z');
    expect(reportWindow('7d', now)).toEqual({ from: '2026-12-06', to: '2026-12-12' });
    expect(reportWindow('30d', now)).toEqual({ from: '2026-11-13', to: '2026-12-12' });
    expect(reportPath('90d', now)).toBe('/admin/analytics?from=2026-09-14&to=2026-12-12');
  });
});

describe('values', () => {
  it('never turns missing, hidden or untracked into zero', () => {
    expect(countState(undefined)).toEqual({ state: 'missing', value: null });
    expect(countState({ status: 'NOT_TRACKED', value: null })).toEqual({ state: 'not-tracked', value: null });
    expect(countState({ status: 'NO_DATA', value: null })).toEqual({ state: 'missing', value: null });
    expect(countState(ok(0))).toEqual({ state: 'value', value: 0 });
  });

  it('formats rates and hypotheses', () => {
    expect(pct(null)).toBe('—');
    expect(pct(0.4)).toBe('40%');
    expect(pct(0.125, 1)).toBe('12.5%');
    expect(hypothesisLabel({ min: 0.35, max: 0.45 })).toBe('35–45%');
    expect(hypothesisLabel({ min: 0.7 })).toBe('70%+');
    expect(hypothesisLabel(undefined)).toBeNull();
  });

  it('compares a rate with its hypothesis', () => {
    expect(compareToHypothesis(0.3, { min: 0.35, max: 0.45 })).toBe('below');
    expect(compareToHypothesis(0.4, { min: 0.35, max: 0.45 })).toBe('within');
    expect(compareToHypothesis(0.5, { min: 0.35, max: 0.45 })).toBe('above');
    expect(compareToHypothesis(0.9, { min: 0.7 })).toBe('within');
    expect(compareToHypothesis(null, { min: 0.7 })).toBeNull();
    expect(compareToHypothesis(0.5, undefined)).toBeNull();
  });
});

describe('funnel', () => {
  it('builds the four pilot steps with their own rates and hypotheses', () => {
    const f = buildFunnel(report());
    expect(f.map((s) => s.key)).toEqual(['invitations', 'onboarding', 'offered', 'mutual']);
    expect(f[0]).toMatchObject({ numerator: 8, denominator: 20, rate: 0.4, comparison: 'within' });
    expect(f[1]).toMatchObject({ rate: 0.5, comparison: 'below' });
    expect(f[2]).toMatchObject({ rate: 0.6, comparison: 'within' });
    expect(f[3]!.rate).toBeCloseTo(3 / 13);
  });

  it('keeps a step with no denominator as NO_DATA, not 0%', () => {
    const r = report();
    r.acquisition.invitationAcceptance = rate(0, 0, { min: 0.35, max: 0.45 });
    const s = buildFunnel(r)[0]!;
    expect(s.status).toBe('NO_DATA');
    expect(s.rate).toBeNull();
    expect(s.comparison).toBeNull();
  });

  it('reports introduction paths separately, platform-discovered first', () => {
    const rows = typeRows(report());
    expect(rows[0]).toMatchObject({ type: 'PLATFORM_DISCOVERED', group: 'platform', offered: 10, approval: 1 / 8 });
    expect(rows.find((r) => r.type === 'NETWORK_REFERRAL')).toMatchObject({ group: 'referral', offered: 0, approval: null, approvalStatus: 'NO_DATA' });
  });
});

describe('trends', () => {
  it('marks buckets before the first record as before data, and hidden ones as hidden', () => {
    const s = series([3, null, 6], { firstRecordDay: '2026-12-02' });
    expect(pointState(s.points[0]!, s)).toBe('before');
    expect(pointState(s.points[1]!, s)).toBe('hidden');
    expect(pointState(s.points[2]!, s)).toBe('value');
    expect(pointState(s.points[0]!, { ...s, firstRecordDay: null })).toBe('before');
  });

  it('counts a week bucket that contains the first record day', () => {
    const s = series([7], { bucket: 'week', firstRecordDay: '2026-12-04' });
    expect(pointState(s.points[0]!, s)).toBe('value');
  });

  it('merges series into rows with gaps, never zeros, for hidden buckets', () => {
    const rows = mergeTrends([
      { key: 'signups', data: series([5, null]) },
      { key: 'matches', data: series([0, 6], { metric: 'matches' }) },
      { key: 'joins', data: undefined },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ signups: 5, matches: 0, joins: null });
    expect(rows[1]).toMatchObject({ signups: null, matches: 6 });
  });

  it('summarises totals and compares halves only when every bucket is visible', () => {
    expect(summarise(series([5, 5, 0, 6, 4, 5]))).toMatchObject({ total: 25, hidden: 0, delta: { kind: 'change', ratio: 0.5 } });
    expect(summarise(series([5, null, 0, 6, 4, 5]))).toMatchObject({ total: 20, hidden: 1, delta: { kind: 'hidden' } });
    expect(summarise(series([0, 0, 0, 6]))!.delta).toEqual({ kind: 'new' });
    expect(summarise(series([5, 5]))!.delta).toEqual({ kind: 'steady' });
    expect(summarise(series([5, 6], { firstRecordDay: '2026-12-02' }))!.delta).toEqual({ kind: 'early' });
    expect(summarise(series([0, 0]))).toMatchObject({ total: 0, delta: { kind: 'quiet' } });
    expect(summarise(series([null, null]))!.total).toBeNull();
    expect(summarise(undefined)).toBeNull();
  });

  it('words the delta', () => {
    expect(deltaText({ kind: 'change', ratio: 0.5 })).toBe('+50% vs the earlier half');
    expect(deltaText({ kind: 'change', ratio: -0.25 })).toBe('−25% vs the earlier half');
    expect(deltaText({ kind: 'hidden' })).toMatch(/hidden/);
  });
});

describe('breakdowns', () => {
  it('keeps hidden cells as null and scales bars against visible cells', () => {
    const { rows } = breakdownRows(report().participation.byAgeBand);
    expect(rows.map((r) => r.count)).toEqual([12, null, 0, null]);
    expect(rows[0]!.share).toBe(1);
    expect(rows[1]!.share).toBe(0);
  });

  it('can drop zeros, listing hidden cells last', () => {
    const { rows, zeros } = breakdownRows(
      {
        suppressed: true,
        cells: [
          { key: 'a', label: 'A', count: null },
          { key: 'b', label: 'B', count: 0 },
          { key: 'c', label: 'C', count: 9 },
          { key: 'd', label: 'D', count: 20 },
        ],
      },
      { dropZeros: true },
    );
    expect(rows.map((r) => r.key)).toEqual(['d', 'c', 'a']);
    expect(zeros).toBe(1);
  });
});

describe('heatmap', () => {
  it('sums visible cells, counts hidden ones and finds the peak', () => {
    const cells = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0 as number | null));
    cells[0]![9] = 12;
    cells[0]![10] = null;
    cells[4]![20] = 7;
    const s = heatmapSummary(cells);
    expect(s.visibleTotal).toBe(19);
    expect(s.hiddenCells).toBe(1);
    expect(s.byWeekday[0]).toEqual({ day: 'Mon', total: 12, partial: true });
    expect(s.byWeekday[4]).toEqual({ day: 'Fri', total: 7, partial: false });
    expect(s.byHour[10]!.partial).toBe(true);
    expect(s.peak).toEqual({ day: 'Mon', hour: 9, value: 12 });
  });

  it('has no peak when everything is zero or hidden', () => {
    expect(heatmapSummary([[0, null]]).peak).toBeNull();
  });
});

describe('csv', () => {
  it('escapes cells and neutralises formulas', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(0)).toBe('0');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell(Number.NaN)).toBe('');
  });

  it('writes a header and CRLF rows', () => {
    const csv = buildCsv([{ dataset: 'x', value: 3, suppressed: 'no' }]);
    const [head, row] = csv.split('\r\n');
    expect(head!.split(',')).toContain('suppressed');
    expect(row).toBe('x,,,,,,,,3,,,,,,no');
  });

  it('exports suppressed report cells as empty with suppressed=yes, and untracked as empty', () => {
    const rows = reportCsvRows(report());
    const hidden = rows.find((r) => r.metric === 'by_age_band' && r.key === '31-35')!;
    expect(hidden).toMatchObject({ value: null, suppressed: 'yes', status: 'SUPPRESSED' });
    const zero = rows.find((r) => r.metric === 'by_age_band' && r.key === '36-40')!;
    expect(zero).toMatchObject({ value: 0, suppressed: 'no' });
    expect(rows.some((r) => r.metric === 'marketing_spend')).toBe(false); // never collected, so never listed
    expect(rows.find((r) => r.metric === 'referral_acceptance')).toMatchObject({ status: 'NO_DATA', rate: null });
    expect(rows.find((r) => r.metric === 'invitation_acceptance')).toMatchObject({ rate: 0.4, hypothesis_min: 0.35, hypothesis_max: 0.45 });
    expect(rows[0]).toMatchObject({ window_from: '2026-11-13', window_to: '2026-12-12' });
    // Aggregates only: nothing looks like an id or a person.
    expect(buildCsv(rows)).not.toMatch(/@|userId/);
  });

  it('exports trend buckets with hidden and before-data states', () => {
    const rows = trendCsvRows([series([3, null, 6], { firstRecordDay: '2026-12-02' })]);
    expect(rows.map((r) => [r.status, r.value, r.suppressed])).toEqual([
      ['BEFORE_DATA', null, 'no'],
      ['SUPPRESSED', null, 'yes'],
      ['OK', 6, 'no'],
    ]);
    expect(rows[0]).toMatchObject({ window_from: '2026-12-01', window_to: '2026-12-03' });
  });

  it('hides small counts in a file even when the person saving it sees them', () => {
    const full: TrendSeries = {
      metric: 'signups', range: '7d', bucket: 'day', from: '2026-12-01T00:00:00.000Z', to: '2026-12-05T00:00:00.000Z', status: 'OK', firstRecordDay: '2026-12-01', minCellSize: 1,
      points: [9, 2, 6, 0].map((value, i) => ({ bucketStart: `2026-12-0${i + 1}`, value, suppressed: false })),
    };
    expect(trendCsvRows([full]).map((r) => r.value)).toEqual([9, null, null, 0]);
  });
  it('exports every heatmap cell', () => {
    const cells = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0 as number | null));
    cells[2]![14] = null;
    const h: ActivityHeatmap = {
      metric: 'reports',
      range: '30d',
      timeZone: 'Africa/Lagos',
      from: '2026-11-13T00:00:00.000Z',
      to: '2026-12-13T00:00:00.000Z',
      status: 'OK',
      minCellSize: 5,
      cells,
      suppressed: true,
    };
    const rows = heatmapCsvRows(h);
    expect(rows).toHaveLength(168);
    expect(rows.find((r) => r.key === 'Wed 14:00')).toMatchObject({ value: null, suppressed: 'yes' });
  });
});
