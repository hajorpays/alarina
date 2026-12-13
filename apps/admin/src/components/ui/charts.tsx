'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from './data';

/**
 * Charts. The Recharts-based ones load in their own chunk, only on pages that draw them, with a
 * skeleton the same height meanwhile, so the shell and the first tiles appear without waiting
 * for the charting library. The heatmap has no dependencies and loads with the page.
 */
export type { SeriesDef } from './charts-recharts';
export { Heatmap } from './heatmap';

export const StackedBars = dynamic(() => import('./charts-recharts').then((m) => m.StackedBars), {
  ssr: false,
  loading: () => <Skeleton className="h-[260px] w-full rounded-card" />,
}) as typeof import('./charts-recharts').StackedBars;

export const AreaTrend = dynamic(() => import('./charts-recharts').then((m) => m.AreaTrend), {
  ssr: false,
  loading: () => <Skeleton className="h-[220px] w-full rounded-card" />,
}) as typeof import('./charts-recharts').AreaTrend;
