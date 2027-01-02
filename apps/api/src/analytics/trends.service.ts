import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ADMIN_ROLES,
  smallestCell,
  suppress,
  type ActivityHeatmap,
  type ActivityMetric,
  type TrendBucket,
  type TrendMetric,
  type TrendRange,
  type TrendSeries,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';

const DAY = 86_400_000;
const RANGE_DAYS: Record<TrendRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

/**
 * Where each metric is counted from: a fixed table, timestamp column and condition. These are
 * constants, never built from input, so they are safe to put in SQL as written.
 */
const SOURCES: Record<TrendMetric, { table: string; column: string; where: string }> = {
  // People who made an account: not guest matchmakers, set-up profiles, staff or App Review demo people.
  signups: {
    table: 'users',
    column: 'created_at',
    where: `guest_at IS NULL AND hosted_at IS NULL AND review_demo = false AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = users.id AND r.role::text IN (${ADMIN_ROLES.map((r) => `'${r}'`).join(', ')}))`,
  },
  invitations_sent: { table: 'invitations', column: 'created_at', where: 'TRUE' },
  invitations_accepted: { table: 'invitations', column: 'responded_at', where: "status = 'ACCEPTED'" },
  circle_joins: { table: 'circle_members', column: 'joined_at', where: 'joined_at IS NOT NULL' },
  // Both said yes (an introduction confirmed), whatever path it came by.
  matches: { table: 'introduction_proposals', column: 'confirmed_at', where: 'confirmed_at IS NOT NULL' },
  reports_opened: { table: 'reports', column: 'created_at', where: 'TRUE' },
  verifications_completed: {
    table: 'verification_records',
    column: 'completed_at',
    where: "completed_at IS NOT NULL AND status IN ('VERIFIED', 'EXPIRED')",
  },
};
const ACTIVITY_SOURCES: Record<ActivityMetric, TrendMetric> = { signups: 'signups', reports: 'reports_opened' };

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Super admins can open every account, so nothing is hidden from them (ADR 0018, amended 2027-01-02). */
const smallest = (actor: AuthContext) => smallestCell(actor.roles);

/**
 * Time series and the weekday × hour heatmap for the admin dashboard (ADR 0062). Computed on
 * request from the live database like the pilot report (ADR 0018): counts only, never a person,
 * and the same small-cell suppression (`suppress`) on every bucket and cell. Each view is audited.
 */
@Injectable()
export class TrendsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Whole UTC days ending today. Weekly buckets start on the Monday on or before the first day. */
  window(range: TrendRange, bucket: TrendBucket, now = new Date()): { from: Date; to: Date; buckets: string[] } {
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const to = new Date(today + DAY);
    let from = new Date(today - (RANGE_DAYS[range] - 1) * DAY);
    if (bucket === 'week') from = new Date(from.getTime() - ((from.getUTCDay() + 6) % 7) * DAY);
    const step = bucket === 'week' ? 7 * DAY : DAY;
    const buckets: string[] = [];
    for (let t = from.getTime(); t < to.getTime(); t += step) buckets.push(isoDay(new Date(t)));
    return { from, to, buckets };
  }

  async trends(
    actor: AuthContext,
    metric: TrendMetric,
    range: TrendRange,
    bucket: TrendBucket,
    requestId?: string,
  ): Promise<TrendSeries> {
    const { from, to, buckets } = this.window(range, bucket);
    const s = SOURCES[metric];
    const col = Prisma.raw(`"${s.column}"`);
    const unit = Prisma.raw(bucket === 'week' ? "'week'" : "'day'");
    const [rows, first] = await Promise.all([
      this.prisma.$queryRaw<{ b: string; n: number }[]>`
        SELECT to_char(date_trunc(${unit}, ${col} AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS b, count(*)::int AS n
        FROM ${Prisma.raw(`"${s.table}"`)}
        WHERE ${Prisma.raw(s.where)} AND ${col} >= ${from} AND ${col} < ${to}
        GROUP BY 1`,
      this.prisma.$queryRaw<{ first: Date | null }[]>`
        SELECT min(${col}) AS first FROM ${Prisma.raw(`"${s.table}"`)} WHERE ${Prisma.raw(s.where)}`,
    ]);
    const counts = Object.fromEntries(rows.map((r) => [r.b, Number(r.n)]));
    const breakdown = suppress(counts, Object.fromEntries(buckets.map((b) => [b, b])), smallest(actor));
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: actor.userId,
      action: 'analytics.trends_viewed',
      targetType: 'analytics',
      metadata: { metric, range, bucket },
      requestId,
    });
    const firstAt = first[0]?.first ?? null;
    return {
      metric,
      range,
      bucket,
      from: from.toISOString(),
      to: to.toISOString(),
      status: rows.some((r) => Number(r.n) > 0) ? 'OK' : 'NO_DATA',
      firstRecordDay: firstAt ? isoDay(new Date(firstAt)) : null,
      minCellSize: smallest(actor),
      points: breakdown.cells.map((c) => ({ bucketStart: c.key, value: c.count, suppressed: c.count === null })),
    };
  }

  async activity(actor: AuthContext, metric: ActivityMetric, range: TrendRange, requestId?: string): Promise<ActivityHeatmap> {
    const { from, to } = this.window(range, 'day');
    const s = SOURCES[ACTIVITY_SOURCES[metric]];
    const col = Prisma.raw(`"${s.column}"`);
    // ISO weekday (1 = Monday) and hour, in Lagos time.
    const rows = await this.prisma.$queryRaw<{ d: number; h: number; n: number }[]>`
      SELECT extract(isodow FROM ${col} AT TIME ZONE 'Africa/Lagos')::int AS d,
             extract(hour FROM ${col} AT TIME ZONE 'Africa/Lagos')::int AS h,
             count(*)::int AS n
      FROM ${Prisma.raw(`"${s.table}"`)}
      WHERE ${Prisma.raw(s.where)} AND ${col} >= ${from} AND ${col} < ${to}
      GROUP BY 1, 2`;
    const key = (d: number, h: number) => `${d}-${h}`;
    const labels: Record<string, string> = {};
    for (let d = 1; d <= 7; d++) for (let h = 0; h < 24; h++) labels[key(d, h)] = key(d, h);
    const breakdown = suppress(Object.fromEntries(rows.map((r) => [key(Number(r.d), Number(r.h)), Number(r.n)])), labels, smallest(actor));
    const byKey = new Map(breakdown.cells.map((c) => [c.key, c.count]));
    const cells: (number | null)[][] = [];
    for (let d = 1; d <= 7; d++) {
      const row: (number | null)[] = [];
      for (let h = 0; h < 24; h++) {
        const v = byKey.get(key(d, h)); // null = suppressed; keep it, don't turn it into 0
        row.push(v === undefined ? 0 : v);
      }
      cells.push(row);
    }
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: actor.userId,
      action: 'analytics.activity_viewed',
      targetType: 'analytics',
      metadata: { metric, range },
      requestId,
    });
    return {
      metric,
      range,
      timeZone: 'Africa/Lagos',
      from: from.toISOString(),
      to: to.toISOString(),
      status: rows.some((r) => Number(r.n) > 0) ? 'OK' : 'NO_DATA',
      minCellSize: smallest(actor),
      cells,
      suppressed: breakdown.suppressed,
    };
  }
}
