// Pilot analytics (CLAUDE.md §6.14, ADR 0018). Aggregates only — never a list of people — with
// small-cell suppression on breakdowns, and an explicit difference between "zero" and "not tracked".

/** Breakdown cells below this are suppressed so that nobody can be singled out. */
export const MIN_CELL_SIZE = 5;
/**
 * The smallest group someone may see. Super admins can open every account, so hiding a small count
 * from them protects nobody; everyone else keeps MIN_CELL_SIZE. Files they export still hide it.
 */
export const smallestCell = (roles: readonly string[]): number => (roles.includes('SUPER_ADMIN') ? 1 : MIN_CELL_SIZE);
/** Longest reporting window, in days. */
export const MAX_ANALYTICS_DAYS = 366;

/**
 * - OK: measured.
 * - NO_DATA: measurable, but nothing has happened yet (a rate with a zero denominator).
 * - NOT_TRACKED: the product does not collect this yet — never shown as zero.
 */
export type MetricStatus = 'OK' | 'NO_DATA' | 'NOT_TRACKED';

export interface CountMetric {
  status: MetricStatus;
  value: number | null;
}

export interface RateMetric {
  status: MetricStatus;
  numerator: number | null;
  denominator: number | null;
  /** 0–1, or null when there is no denominator or it isn't tracked. */
  rate: number | null;
  /** The §6.14 pilot hypothesis for comparison — a hypothesis, not a benchmark. */
  hypothesis?: { min: number; max?: number };
}

export interface BreakdownCell {
  key: string;
  label: string;
  /** null = suppressed (fewer than MIN_CELL_SIZE, or needed to protect another cell). */
  count: number | null;
}

export interface Breakdown {
  cells: BreakdownCell[];
  suppressed: boolean;
}

export interface DurationMetric {
  status: MetricStatus;
  /** Median days. */
  medianDays: number | null;
  sample: number;
}

export interface AnalyticsReport {
  window: { from: string; to: string };
  generatedAt: string;
  acquisition: {
    matchmakersRecruited: CountMetric;
    repeatMatchmakers: RateMetric;
    nominations: CountMetric;
    invitationAcceptance: RateMetric;
    networkReferrals: CountMetric;
    referralAcceptance: RateMetric;
    marketingSpend: CountMetric;
    acquisitionCost: CountMetric;
  };
  participation: {
    onboardingCompletionAfterAcceptance: RateMetric;
    activeEligibleParticipants: CountMetric;
    byAgeBand: Breakdown;
    byState: Breakdown;
    byIntention: Breakdown;
  };
  trust: {
    verificationsStarted: CountMetric;
    verificationCompletion: RateMetric;
    recommendationsSubmitted: CountMetric;
    recommendationAcceptance: RateMetric;
  };
  introductions: {
    /** Each person who was offered at least one introduction in the window, among those eligible. */
    participantsOffered: RateMetric;
    platformCandidatesGenerated: CountMetric;
    platformCandidatesAcrossNetworks: CountMetric;
    byType: {
      type: string;
      label: string;
      offered: CountMetric;
      mutualApproval: RateMetric;
    }[];
    mutualApprovalOverall: RateMetric;
    timeToFirstIntroduction: DurationMetric;
    conversationsOpened: CountMetric;
  };
  safety: {
    reports: CountMetric;
    reportsByCategory: Breakdown;
    safetyActions: CountMetric;
    /** Ratings submitted in the window (a topic and a 1–5 rating; nothing typed). */
    userFeedback: CountMetric;
    feedbackByRating: Breakdown;
  };
}

/** §6.14 pilot hypotheses (not benchmarks). */
export const PILOT_HYPOTHESES = {
  invitationAcceptance: { min: 0.35, max: 0.45 },
  onboardingCompletionAfterAcceptance: { min: 0.7 },
  participantsOffered: { min: 0.5 },
  mutualApprovalOverall: { min: 0.2, max: 0.3 },
  repeatMatchmakers: { min: 0.3 },
} as const;

export const notTracked = (): CountMetric => ({ status: 'NOT_TRACKED', value: null });
export const count = (value: number): CountMetric => ({ status: 'OK', value });

export function rate(
  numerator: number,
  denominator: number,
  hypothesis?: { min: number; max?: number },
): RateMetric {
  return denominator > 0
    ? { status: 'OK', numerator, denominator, rate: numerator / denominator, hypothesis }
    : { status: 'NO_DATA', numerator, denominator, rate: null, hypothesis };
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * Small-cell suppression for a breakdown. Cells with 1..MIN_CELL_SIZE-1 people are hidden. If
 * exactly one cell is hidden, the next-smallest non-zero cell is hidden too, so the hidden value
 * can't be worked out by subtraction from another reported total. Zero cells stay visible: they
 * describe nobody.
 */
export function suppress(
  counts: Record<string, number>,
  labels: Record<string, string>,
  min: number = MIN_CELL_SIZE,
): Breakdown {
  const keys = Object.keys(labels);
  const cells: BreakdownCell[] = keys.map((key) => ({
    key,
    label: labels[key]!,
    count: counts[key] ?? 0,
  }));
  const small = cells.filter((c) => c.count! > 0 && c.count! < min);
  for (const c of small) c.count = null;
  if (small.length === 1) {
    const next = cells
      .filter((c) => c.count !== null && c.count > 0)
      .sort((a, b) => a.count! - b.count!)[0];
    if (next) next.count = null;
  }
  return { cells, suppressed: cells.some((c) => c.count === null) };
}
