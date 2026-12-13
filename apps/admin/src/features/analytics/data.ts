'use client';

import { keepPreviousData, useQueries, type UseQueryResult } from '@tanstack/react-query';
import {
  TREND_METRICS,
  type ActivityHeatmap,
  type ActivityMetric,
  type AnalyticsReport,
  type TrendBucket,
  type TrendMetric,
  type TrendRange,
  type TrendSeries,
} from '@alarina/shared';
import { api } from '@/lib/api';
import { useApi } from '@/lib/query';
import { activityPath, reportPath, trendPath } from './logic';

const REFRESH = 60_000;
/** Keeps the last figures on screen while another range loads. */
const SMOOTH = { refetchInterval: REFRESH, placeholderData: keepPreviousData } as const;

export type TrendMap = Record<TrendMetric, UseQueryResult<TrendSeries>>;

export interface AnalyticsData {
  canReport: boolean;
  canTrends: boolean;
  report: UseQueryResult<AnalyticsReport>;
  trends: TrendMap;
  activity: UseQueryResult<ActivityHeatmap>;
}

/**
 * Everything the section shows, fetched once at the top so every tab (and the CSV export) uses
 * the same loaded numbers. Only calls what the role may call; each view is audited by the API.
 * The heatmap loads only once the Activity tab has been opened.
 */
export function useAnalyticsData(opts: {
  canReport: boolean;
  canTrends: boolean;
  range: TrendRange;
  bucket: TrendBucket;
  activityMetric: ActivityMetric;
  loadActivity: boolean;
  today: Date;
}): AnalyticsData {
  const { canReport, canTrends, range, bucket, activityMetric, loadActivity, today } = opts;
  const report = useApi<AnalyticsReport>(canReport ? reportPath(range, today) : null, SMOOTH);
  const results = useQueries({
    queries: TREND_METRICS.map((m) => {
      const path = trendPath(m, range, bucket);
      // Same cache key shape as useApi, so the Overview's tiles share these.
      return { queryKey: [path], queryFn: () => api<TrendSeries>(path), enabled: canTrends, ...SMOOTH };
    }),
  });
  const trends = Object.fromEntries(TREND_METRICS.map((m, i) => [m, results[i]!])) as TrendMap;
  const activity = useApi<ActivityHeatmap>(canTrends && loadActivity ? activityPath(activityMetric, range) : null, SMOOTH);
  return { canReport, canTrends, report, trends, activity };
}
