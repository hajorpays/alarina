'use client';

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';
import { useCalm } from '@/lib/appearance';

export interface SeriesDef {
  key: string;
  label: string;
  /** A CSS colour or variable, e.g. 'var(--hue-sand)'. */
  color: string;
}

const AXIS = { stroke: 'var(--fg-faint)', fontSize: 11, tickLine: false, axisLine: false } as const;

function GlassTooltip({ active, payload, label, series }: Partial<TooltipContentProps> & { series: SeriesDef[] }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-strong rounded-ctl px-3 py-2 text-[12px]">
      <div className="mb-1 font-semibold">{String(label ?? '')}</div>
      {payload.map((p) => {
        const def = series.find((s) => s.key === p.dataKey);
        return (
          <div key={String(p.dataKey)} className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: def?.color }} />
            <span className="text-fg-soft">{def?.label ?? String(p.dataKey)}</span>
            <span className="ml-auto pl-3 font-semibold tabular-nums">{p.value == null ? '—' : Number(p.value).toLocaleString('en-NG')}</span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Stacked bars with a glass tooltip (the reference's energy chart). Bars grow in from the
 * baseline; `null` values leave a gap (suppressed or missing, never drawn as zero).
 */
export function StackedBars<Row extends Record<string, unknown>>({
  data,
  xKey,
  series,
  height = 260,
}: {
  data: Row[];
  xKey: string;
  series: SeriesDef[];
  height?: number;
}) {
  const calm = useCalm();
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="rgb(127 127 127 / 0.15)" />
          <XAxis dataKey={xKey as never} {...AXIS} />
          <YAxis {...AXIS} width={36} allowDecimals={false} />
          <Tooltip cursor={{ fill: 'rgb(127 127 127 / 0.08)', radius: 8 }} content={(p) => <GlassTooltip {...p} series={series} />} />
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              stackId="a"
              fill={s.color}
              radius={i === series.length - 1 ? [6, 6, 2, 2] : [2, 2, 2, 2]}
              isAnimationActive={!calm}
              animationDuration={900}
              animationBegin={i * 120}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** A soft area trend line with gradient fill. */
export function AreaTrend<Row extends Record<string, unknown>>({
  data,
  xKey,
  series,
  height = 220,
}: {
  data: Row[];
  xKey: string;
  series: SeriesDef[];
  height?: number;
}) {
  const calm = useCalm();
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`fill-${s.key}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.45} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke="rgb(127 127 127 / 0.15)" />
          <XAxis dataKey={xKey as never} {...AXIS} />
          <YAxis {...AXIS} width={36} allowDecimals={false} />
          <Tooltip content={(p) => <GlassTooltip {...p} series={series} />} />
          {series.map((s) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              stroke={s.color}
              strokeWidth={2.5}
              fill={`url(#fill-${s.key})`}
              connectNulls={false}
              isAnimationActive={!calm}
              animationDuration={1000}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
