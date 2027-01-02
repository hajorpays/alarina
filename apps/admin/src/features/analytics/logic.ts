import { suppress } from '@alarina/shared';
import type {
  ActivityHeatmap,
  ActivityMetric,
  AnalyticsReport,
  Breakdown,
  BreakdownCell,
  CountMetric,
  MetricStatus,
  RateMetric,
  TrendBucket,
  TrendMetric,
  TrendPoint,
  TrendRange,
  TrendSeries,
} from '@alarina/shared';
import { ApiError } from '@/lib/api';

// Pure helpers for the Analytics section (ADR 0018, 0062). The one rule everywhere: a suppressed
// value is hidden, a missing value is "—", and neither is ever turned into a zero.

const DAY = 86_400_000;
export const RANGE_DAYS: Record<TrendRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

// ─── Paths ────────────────────────────────────────────────────────────────

const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * The pilot report window matching a trends range: whole UTC days ending today, `to` inclusive,
 * the same days the trends endpoint covers.
 */
export function reportWindow(range: TrendRange, now: Date): { from: string; to: string } {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { from: ymd(today - (RANGE_DAYS[range] - 1) * DAY), to: ymd(today) };
}

export function reportPath(range: TrendRange, now: Date): string {
  const w = reportWindow(range, now);
  return `/admin/analytics?from=${w.from}&to=${w.to}`;
}

export const trendPath = (metric: TrendMetric, range: TrendRange, bucket: TrendBucket) =>
  `/admin/analytics/trends?metric=${metric}&range=${range}&bucket=${bucket}`;

export const activityPath = (metric: ActivityMetric, range: TrendRange) => `/admin/analytics/activity?metric=${metric}&range=${range}`;

// ─── Metric labels ────────────────────────────────────────────────────────

export const TREND_LABELS: Record<TrendMetric, string> = {
  signups: 'Sign-ups',
  invitations_sent: 'Invitations sent',
  invitations_accepted: 'Invitations accepted',
  circle_joins: 'Circle joins',
  matches: 'Matches',
  reports_opened: 'Reports opened',
  verifications_completed: 'Verifications completed',
};

// ─── Single values ────────────────────────────────────────────────────────

/** How one count or rate should read on screen. */
export type ValueState = 'value' | 'hidden' | 'missing' | 'not-tracked';

export function countState(m: CountMetric | undefined): { state: ValueState; value: number | null } {
  if (!m) return { state: 'missing', value: null };
  if (m.status === 'NOT_TRACKED') return { state: 'not-tracked', value: null };
  if (m.value == null) return { state: m.status === 'NO_DATA' ? 'missing' : 'hidden', value: null };
  return { state: 'value', value: m.value };
}

export function rateValue(m: RateMetric | undefined): number | null {
  return m && m.status === 'OK' && m.rate != null ? m.rate : null;
}

export const pct = (r: number | null | undefined, digits = 0): string =>
  r == null ? '—' : `${(r * 100).toFixed(digits).replace(/\.0+$/, '')}%`;

/** "70%+" or "35–45%", from a §6.14 pilot hypothesis. */
export function hypothesisLabel(h: RateMetric['hypothesis'] | undefined): string | null {
  if (!h) return null;
  const p = (n: number) => Math.round(n * 100);
  return h.max != null ? `${p(h.min)}–${p(h.max)}%` : `${p(h.min)}%+`;
}

export type Comparison = 'below' | 'within' | 'above';

/** Where a measured rate sits against its hypothesis; null when either is missing. */
export function compareToHypothesis(rate: number | null, h: RateMetric['hypothesis'] | undefined): Comparison | null {
  if (rate == null || !h) return null;
  if (rate < h.min) return 'below';
  if (h.max != null && rate > h.max) return 'above';
  return 'within';
}

export const COMPARISON_TEXT: Record<Comparison, string> = {
  below: 'Below the aim so far',
  within: 'On aim',
  above: 'Above the aim',
};

// ─── Trends ───────────────────────────────────────────────────────────────

function addDays(day: string, days: number): string {
  return ymd(Date.parse(`${day}T00:00:00Z`) + days * DAY);
}

export type PointState = 'value' | 'hidden' | 'before';

/**
 * A bucket that ends on or before the first record of its kind is "before we had data", not zero.
 * A week bucket that contains the first record day counts.
 */
export function pointState(p: TrendPoint, s: Pick<TrendSeries, 'firstRecordDay' | 'bucket'>): PointState {
  const first = s.firstRecordDay?.slice(0, 10);
  if (first == null || addDays(p.bucketStart, s.bucket === 'week' ? 7 : 1) <= first) return 'before';
  if (p.suppressed || p.value == null) return 'hidden';
  return 'value';
}

export const bucketLabel = (bucketStart: string): string =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${bucketStart}T00:00:00Z`));

export type TrendRow = { label: string; bucketStart: string } & Record<string, number | null | string>;

/** Joins series into chart rows by bucket. Hidden and before-data buckets become null (a gap). */
export function mergeTrends(series: readonly { key: string; data: TrendSeries | undefined }[]): TrendRow[] {
  const rows = new Map<string, TrendRow>();
  for (const { key, data } of series) {
    if (!data) continue;
    for (const p of data.points) {
      const row = rows.get(p.bucketStart) ?? ({ label: bucketLabel(p.bucketStart), bucketStart: p.bucketStart } as TrendRow);
      row[key] = pointState(p, data) === 'value' ? p.value : null;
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

export type Delta =
  | { kind: 'change'; ratio: number }
  | { kind: 'new' }
  | { kind: 'steady' }
  | { kind: 'hidden' }
  | { kind: 'early' }
  | { kind: 'quiet' };

export interface SeriesSummary {
  /** Sum of the visible buckets; null when none are visible. */
  total: number | null;
  /** Buckets hidden by suppression. The total leaves them out. */
  hidden: number;
  delta: Delta;
}

/**
 * Totals a series and compares the later half of its buckets with the earlier half. The
 * comparison is only made when every bucket in both halves is visible and after the first
 * record; otherwise it says why it can't be.
 */
export function summarise(s: TrendSeries | undefined): SeriesSummary | null {
  if (!s) return null;
  const states = s.points.map((p) => ({ p, st: pointState(p, s) }));
  let total: number | null = null;
  let hidden = 0;
  for (const { p, st } of states) {
    if (st === 'value') total = (total ?? 0) + (p.value ?? 0);
    if (st === 'hidden') hidden++;
  }
  if (s.status === 'NO_DATA') return { total, hidden, delta: { kind: 'quiet' } };
  const half = Math.floor(states.length / 2);
  const earlier = states.slice(0, half);
  const later = states.slice(states.length - half);
  const both = [...earlier, ...later];
  let delta: Delta;
  if (half === 0 || both.some((x) => x.st === 'before')) delta = { kind: 'early' };
  else if (both.some((x) => x.st === 'hidden')) delta = { kind: 'hidden' };
  else {
    const sum = (xs: typeof earlier) => xs.reduce((n, x) => n + (x.p.value ?? 0), 0);
    const a = sum(earlier);
    const b = sum(later);
    if (a === b) delta = { kind: 'steady' };
    else if (a === 0) delta = { kind: 'new' };
    else delta = { kind: 'change', ratio: (b - a) / a };
  }
  return { total, hidden, delta };
}

export function deltaText(d: Delta): string {
  switch (d.kind) {
    case 'change':
      return `${d.ratio > 0 ? '+' : '−'}${pct(Math.abs(d.ratio))} vs the earlier half`;
    case 'new':
      return 'New in the later half';
    case 'steady':
      return 'Steady across the window';
    case 'hidden':
      return 'Trend hidden: small numbers';
    case 'early':
      return 'Still early: building history';
    case 'quiet':
      return 'Getting started';
  }
}

// ─── Funnel ───────────────────────────────────────────────────────────────

export interface FunnelStep {
  key: string;
  label: string;
  /** What the step counts, from → to. */
  from: string;
  to: string;
  status: MetricStatus | 'MISSING';
  numerator: number | null;
  denominator: number | null;
  rate: number | null;
  hypothesis?: { min: number; max?: number };
  comparison: Comparison | null;
}

function step(key: string, label: string, from: string, to: string, m: RateMetric | undefined): FunnelStep {
  const rate = rateValue(m);
  return {
    key,
    label,
    from,
    to,
    status: m?.status ?? 'MISSING',
    numerator: m?.numerator ?? null,
    denominator: m?.denominator ?? null,
    rate,
    hypothesis: m?.hypothesis,
    comparison: compareToHypothesis(rate, m?.hypothesis),
  };
}

/**
 * The pilot funnel, stage by stage. Each step is the API's own rate for its own group in the
 * window, so steps are not one cohort followed through; the screen says so.
 */
export function buildFunnel(r: AnalyticsReport): FunnelStep[] {
  return [
    step('invitations', 'Invitations accepted', 'Invitations answered', 'Accepted', r.acquisition.invitationAcceptance),
    step('onboarding', 'Onboarding finished', 'Accepted invitations', 'Finished onboarding', r.participation.onboardingCompletionAfterAcceptance),
    step('offered', 'Offered an introduction', 'Active, eligible people', 'Offered one', r.introductions.participantsOffered),
    step('mutual', 'Both said yes', 'Introductions decided', 'Both approved', r.introductions.mutualApprovalOverall),
  ];
}

/** The other rates the report measures, with or without a hypothesis. */
export function supportingSteps(r: AnalyticsReport): FunnelStep[] {
  return [
    step('repeat', 'Repeat matchmakers', 'Active matchmakers', 'Acted twice or more', r.acquisition.repeatMatchmakers),
    step('referrals', 'Referrals explored', 'Referrals answered', 'Explored or suggested', r.acquisition.referralAcceptance),
    step('verification', 'Verification completed', 'People who activated', 'ID verified', r.trust.verificationCompletion),
    step('recommendations', 'Recommendations accepted', 'Recommendations answered', 'Accepted', r.trust.recommendationAcceptance),
  ];
}

export type IntroGroup = 'platform' | 'friends' | 'referral';

/** Staff wording for each introduction path; the API's labels are written for members. */
const TYPE_INFO: Record<string, { label: string; group: IntroGroup }> = {
  PLATFORM_DISCOVERED: { label: 'Platform-discovered', group: 'platform' },
  OPEN_MATCH: { label: 'Open singles match', group: 'platform' },
  DIRECT_INTRODUCTION: { label: 'Direct (two friends)', group: 'friends' },
  CIRCLE_MATCH: { label: 'Circle match', group: 'friends' },
  PARTICIPANT_REQUESTED: { label: 'Asked for help', group: 'friends' },
  NETWORK_REFERRAL: { label: 'Network referral', group: 'referral' },
  MULTI_PARTY_INTRODUCTION: { label: 'Multi-party referral', group: 'referral' },
};

export const GROUP_LABEL: Record<IntroGroup, string> = {
  platform: 'Found by the platform',
  friends: 'Made by friends',
  referral: 'Through referrals',
};

export interface TypeRow {
  type: string;
  label: string;
  group: IntroGroup;
  offered: number | null;
  offeredState: ValueState;
  approval: number | null;
  approvalStatus: MetricStatus;
  decided: number | null;
}

/** Introductions by path, platform-discovered first, each reported separately (§6.14). */
export function typeRows(r: AnalyticsReport): TypeRow[] {
  const order: IntroGroup[] = ['platform', 'friends', 'referral'];
  return r.introductions.byType
    .map((t) => {
      const info = TYPE_INFO[t.type] ?? { label: t.label, group: 'friends' as IntroGroup };
      const c = countState(t.offered);
      return {
        type: t.type,
        label: info.label,
        group: info.group,
        offered: c.value,
        offeredState: c.state,
        approval: rateValue(t.mutualApproval),
        approvalStatus: t.mutualApproval.status,
        decided: t.mutualApproval.denominator,
      };
    })
    .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}

// ─── Breakdowns ───────────────────────────────────────────────────────────

export interface BreakdownRow {
  key: string;
  label: string;
  /** null = hidden (small number). */
  count: number | null;
  /** 0–1 against the largest visible cell; 0 for hidden cells. */
  share: number;
}

/**
 * A breakdown as bars. Zero cells can be dropped (37 areas would mostly read 0); hidden cells
 * are kept and listed after the visible ones so they never read as zero.
 */
export function breakdownRows(b: Breakdown | undefined, opts: { dropZeros?: boolean } = {}): { rows: BreakdownRow[]; zeros: number } {
  if (!b) return { rows: [], zeros: 0 };
  const zeros = b.cells.filter((c) => c.count === 0).length;
  const cells = opts.dropZeros ? b.cells.filter((c) => c.count !== 0) : b.cells;
  const max = Math.max(0, ...cells.map((c) => c.count ?? 0));
  const rows = cells.map((c) => ({ key: c.key, label: c.label, count: c.count, share: c.count != null && max > 0 ? c.count / max : 0 }));
  if (opts.dropZeros) rows.sort((a, b) => (a.count == null ? 1 : 0) - (b.count == null ? 1 : 0) || (b.count ?? 0) - (a.count ?? 0));
  return { rows, zeros: opts.dropZeros ? zeros : 0 };
}

// ─── Heatmap ──────────────────────────────────────────────────────────────

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export interface HeatmapSummary {
  visibleTotal: number;
  hiddenCells: number;
  /** Visible total per weekday, Monday first; `partial` when that day has hidden hours. */
  byWeekday: { day: string; total: number; partial: boolean }[];
  /** Visible total per hour of the day, 0–23. */
  byHour: { hour: number; total: number; partial: boolean }[];
  /** The busiest visible hour; null when every cell is zero or hidden. */
  peak: { day: string; hour: number; value: number } | null;
}

export function heatmapSummary(cells: readonly (readonly (number | null)[])[]): HeatmapSummary {
  let visibleTotal = 0;
  let hiddenCells = 0;
  let peak: HeatmapSummary['peak'] = null;
  const byHour = Array.from({ length: 24 }, (_, hour) => ({ hour, total: 0, partial: false }));
  const byWeekday = cells.map((row, d) => {
    let total = 0;
    let partial = false;
    row.forEach((v, h) => {
      if (v == null) {
        hiddenCells++;
        partial = true;
        byHour[h]!.partial = true;
        return;
      }
      total += v;
      byHour[h]!.total += v;
      if (v > 0 && (!peak || v > peak.value)) peak = { day: WEEKDAYS[d] ?? `Day ${d + 1}`, hour: h, value: v };
    });
    visibleTotal += total;
    return { day: WEEKDAYS[d] ?? `Day ${d + 1}`, total, partial };
  });
  return { visibleTotal, hiddenCells, byWeekday, byHour, peak };
}

export const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

// ─── CSV ──────────────────────────────────────────────────────────────────

export const CSV_COLUMNS = [
  'dataset',
  'window_from',
  'window_to',
  'group',
  'metric',
  'key',
  'label',
  'status',
  'value',
  'numerator',
  'denominator',
  'rate',
  'hypothesis_min',
  'hypothesis_max',
  'suppressed',
] as const;

export type CsvRow = Partial<Record<(typeof CSV_COLUMNS)[number], string | number | null>>;

/**
 * One CSV cell. Quotes when needed, and neutralises text that a spreadsheet would run as a
 * formula (=, +, -, @, tab, carriage return at the start). Numbers are written as they are.
 */
export function csvCell(v: string | number | null | undefined): string {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = v;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCsv(rows: readonly CsvRow[]): string {
  const lines = [CSV_COLUMNS.join(',')];
  for (const r of rows) lines.push(CSV_COLUMNS.map((c) => csvCell(r[c])).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

const day10 = (iso: string) => iso.slice(0, 10);
/** The API's `to` is exclusive (the start of the next day); exports say the last day included. */
const lastDay = (isoExclusive: string) => ymd(Date.parse(isoExclusive) - 1);

function countRow(base: CsvRow, metric: string, label: string, m: CountMetric): CsvRow {
  return { ...base, metric, label, status: m.status, value: m.status === 'OK' ? m.value : null, suppressed: 'no' };
}

function rateRow(base: CsvRow, metric: string, label: string, m: RateMetric): CsvRow {
  return {
    ...base,
    metric,
    label,
    status: m.status,
    numerator: m.numerator,
    denominator: m.denominator,
    rate: m.status === 'OK' && m.rate != null ? Math.round(m.rate * 10_000) / 10_000 : null,
    hypothesis_min: m.hypothesis?.min ?? null,
    hypothesis_max: m.hypothesis?.max ?? null,
    suppressed: 'no',
  };
}

/**
 * A saved file travels further than the dashboard, so small counts are hidden in it even when the
 * person saving it (a super admin) sees them on screen. Already-hidden figures stay as they are.
 */
function forFile(cells: readonly BreakdownCell[]): BreakdownCell[] {
  if (cells.some((c) => c.count == null)) return [...cells];
  return suppress(Object.fromEntries(cells.map((c) => [c.key, c.count!])), Object.fromEntries(cells.map((c) => [c.key, c.label]))).cells;
}

function breakdownCsv(base: CsvRow, metric: string, b: Breakdown): CsvRow[] {
  return forFile(b.cells).map((c) => ({
    ...base,
    metric,
    key: c.key,
    label: c.label,
    status: c.count == null ? 'SUPPRESSED' : 'OK',
    value: c.count,
    suppressed: c.count == null ? 'yes' : 'no',
  }));
}

/** Every aggregate in the pilot report, one row each. Suppressed cells have an empty value. */
export function reportCsvRows(r: AnalyticsReport): CsvRow[] {
  const base: CsvRow = { dataset: 'pilot_report', window_from: day10(r.window.from), window_to: lastDay(r.window.to) };
  const g = (group: string): CsvRow => ({ ...base, group });
  const a = r.acquisition;
  const p = r.participation;
  const t = r.trust;
  const i = r.introductions;
  const s = r.safety;
  const ttf = i.timeToFirstIntroduction;
  return [
    countRow(g('acquisition'), 'matchmakers_recruited', 'Matchmakers recruited', a.matchmakersRecruited),
    rateRow(g('acquisition'), 'repeat_matchmakers', 'Repeat matchmakers', a.repeatMatchmakers),
    countRow(g('acquisition'), 'nominations', 'Nominations', a.nominations),
    rateRow(g('acquisition'), 'invitation_acceptance', 'Invitation acceptance', a.invitationAcceptance),
    countRow(g('acquisition'), 'network_referrals', 'Network referrals', a.networkReferrals),
    rateRow(g('acquisition'), 'referral_acceptance', 'Referral acceptance', a.referralAcceptance),
    rateRow(g('participation'), 'onboarding_completion', 'Onboarding completion after acceptance', p.onboardingCompletionAfterAcceptance),
    countRow(g('participation'), 'active_eligible', 'Active eligible participants', p.activeEligibleParticipants),
    ...breakdownCsv(g('participation'), 'by_age_band', p.byAgeBand),
    ...breakdownCsv(g('participation'), 'by_state', p.byState),
    ...breakdownCsv(g('participation'), 'by_intention', p.byIntention),
    countRow(g('trust'), 'verifications_started', 'Verifications started', t.verificationsStarted),
    rateRow(g('trust'), 'verification_completion', 'Verification completion', t.verificationCompletion),
    countRow(g('trust'), 'recommendations_submitted', 'Recommendations submitted', t.recommendationsSubmitted),
    rateRow(g('trust'), 'recommendation_acceptance', 'Recommendation acceptance', t.recommendationAcceptance),
    rateRow(g('introductions'), 'participants_offered', 'Participants offered an introduction', i.participantsOffered),
    countRow(g('introductions'), 'platform_candidates', 'Platform candidates generated', i.platformCandidatesGenerated),
    countRow(g('introductions'), 'platform_candidates_across_networks', 'Platform candidates across networks', i.platformCandidatesAcrossNetworks),
    ...i.byType.flatMap((bt) => [
      { ...countRow(g('introductions'), 'offered_by_type', `Offered: ${TYPE_INFO[bt.type]?.label ?? bt.label}`, bt.offered), key: bt.type },
      { ...rateRow(g('introductions'), 'mutual_approval_by_type', `Mutual approval: ${TYPE_INFO[bt.type]?.label ?? bt.label}`, bt.mutualApproval), key: bt.type },
    ]),
    rateRow(g('introductions'), 'mutual_approval_overall', 'Mutual approval overall', i.mutualApprovalOverall),
    {
      ...g('introductions'),
      metric: 'time_to_first_introduction_median_days',
      label: 'Median days to first introduction',
      status: ttf.status,
      value: ttf.status === 'OK' ? ttf.medianDays : null,
      denominator: ttf.sample,
      suppressed: 'no',
    },
    countRow(g('introductions'), 'conversations_opened', 'Conversations opened', i.conversationsOpened),
    countRow(g('safety'), 'reports', 'Reports', s.reports),
    ...breakdownCsv(g('safety'), 'reports_by_category', s.reportsByCategory),
    countRow(g('safety'), 'safety_actions', 'Safety actions', s.safetyActions),
    countRow(g('safety'), 'user_feedback', 'Feedback ratings', s.userFeedback),
    ...breakdownCsv(g('safety'), 'feedback_by_rating', s.feedbackByRating),
  ];
}

/** One row per bucket. Hidden buckets: empty value, suppressed "yes". Before data: BEFORE_DATA. */
export function trendCsvRows(series: readonly TrendSeries[]): CsvRow[] {
  return series.flatMap((s) => {
    // Keys keep their order: dates are never integer-like.
    const safe = new Map(forFile(s.points.map((p) => ({ key: p.bucketStart, label: p.bucketStart, count: p.suppressed ? null : p.value }))).map((c) => [c.key, c.count]));
    return s.points.map((point) => {
      const value = safe.get(point.bucketStart) ?? null;
      const p = { ...point, value, suppressed: value === null };
      const st = pointState(p, s);
      return {
        dataset: `trend_${s.bucket}`,
        window_from: day10(s.from),
        window_to: lastDay(s.to),
        group: 'trends',
        metric: s.metric,
        key: p.bucketStart,
        label: TREND_LABELS[s.metric] ?? s.metric,
        status: st === 'hidden' ? 'SUPPRESSED' : st === 'before' ? 'BEFORE_DATA' : 'OK',
        value: st === 'value' ? p.value : null,
        suppressed: st === 'hidden' ? 'yes' : 'no',
      };
    });
  });
}

/** One row per weekday × hour cell (Lagos time). */
export function heatmapCsvRows(h: ActivityHeatmap): CsvRow[] {
  const safe = forFile(h.cells.flatMap((row, d) => row.map((count, hour) => ({ key: `${d}-${hour}`, label: '', count }))));
  const hours = h.cells[0]?.length ?? 24;
  return h.cells.flatMap((row, d) =>
    row.map((_, hour) => ({ v: safe[d * hours + hour]!.count, hour })).map(({ v, hour }) => ({
      dataset: 'weekly_rhythm',
      window_from: day10(h.from),
      window_to: lastDay(h.to),
      group: 'activity',
      metric: h.metric,
      key: `${WEEKDAYS[d] ?? d + 1} ${hourLabel(hour)}`,
      label: `${h.metric === 'signups' ? 'Sign-ups' : 'Reports'}, ${h.timeZone}`,
      status: v == null ? 'SUPPRESSED' : 'OK',
      value: v,
      suppressed: v == null ? 'yes' : 'no',
    })),
  );
}

export function csvFilename(dataset: string, now: Date): string {
  return `alarina-${dataset}-${ymd(now.getTime())}.csv`;
}

// ─── Errors ───────────────────────────────────────────────────────────────

/** How to explain a failed call: sign in again, not part of the role, or a plain error. */
export function errorKind(e: unknown): 'reauth' | 'forbidden' | 'other' {
  if (e instanceof ApiError) {
    if (e.code === 'REAUTH_REQUIRED') return 'reauth';
    if (e.status === 403) return 'forbidden';
  }
  return 'other';
}
