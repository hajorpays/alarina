import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PlusSource } from '@prisma/client';
import { ADMIN_ROLES, PLUS_PLANS, type PlusFeature, type PlusPlan, type PlusStatus } from '@alarina/shared';
import { AppError } from '../common/app-error';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

const DAY = 86_400_000;

/** Lagos calendar day as a UTC midnight Date, for @db.Date keys (Lagos is UTC+1, no DST). */
export function lagosDay(now = new Date()): Date {
  const d = new Date(now.getTime() + 3_600_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export const PLAN_DAYS: Record<PlusPlan, number> = { weekly: 7, monthly: 30, quarterly: 90 };

/**
 * Who has MyAlárinà Plus (ADR 0065). The only place that answers it: features call `has` or
 * `require`, the app calls GET /plus. Payment routes write entitlements through `grant`.
 */
@Injectable()
export class PlusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  get paywall(): boolean {
    return this.config.plus.paywall;
  }

  private async current(userId: string, now: Date) {
    return this.prisma.entitlement.findFirst({
      where: { userId, status: { in: ['ACTIVE', 'CANCELLED'] }, startsAt: { lte: now }, endsAt: { gt: now } },
      orderBy: { endsAt: 'desc' },
    });
  }

  async has(userId: string, now = new Date()): Promise<boolean> {
    if (this.config.plus.forEveryone) return true;
    return !!(await this.current(userId, now));
  }

  /** Of these people, who has Plus right now (for ordering coordinators' lists, never for visibility). */
  async withPlus(userIds: string[], now = new Date()): Promise<Set<string>> {
    if (!userIds.length) return new Set();
    if (this.config.plus.forEveryone) return new Set(userIds);
    const rows = await this.prisma.entitlement.findMany({
      where: { userId: { in: userIds }, status: { in: ['ACTIVE', 'CANCELLED'] }, startsAt: { lte: now }, endsAt: { gt: now } },
      select: { userId: true },
    });
    return new Set(rows.map((r) => r.userId));
  }

  /** Throws PLUS_REQUIRED (the app opens the Plus sheet for `feature`). */
  async require(userId: string, feature: PlusFeature, now = new Date()): Promise<void> {
    if (await this.has(userId, now)) return;
    throw new AppError(HttpStatus.FORBIDDEN, 'PLUS_REQUIRED', 'That’s part of MyAlárinà Plus.', { feature });
  }

  async interestsPerDay(userId: string, now = new Date()): Promise<number> {
    return (await this.has(userId, now)) ? this.config.plus.interestsPerDay : this.config.circles.interestsPerDay;
  }

  /** Extra Interested earned by bringing friends (ADR 0071), spent after the day's own. */
  async bonusLeft(userId: string, db: Db = this.prisma): Promise<number> {
    const u = await db.user.findUnique({ where: { id: userId }, select: { bonusInterests: true } });
    return u?.bonusInterests ?? 0;
  }

  /** Use one extra Interested, if any is left. Call inside the sender's locked transaction. */
  async spendBonus(tx: Db, userId: string): Promise<boolean> {
    const r = await tx.user.updateMany({ where: { id: userId, bonusInterests: { gt: 0 } }, data: { bonusInterests: { decrement: 1 } } });
    return r.count === 1;
  }

  async status(userId: string, now = new Date()): Promise<PlusStatus> {
    const cur = this.config.plus.forEveryone ? null : await this.current(userId, now);
    const plus = this.config.plus.forEveryone || !!cur;
    const trialUsed = await this.prisma.entitlement.count({ where: { externalRef: `trial:${userId}` } });
    return {
      plus,
      paywall: this.paywall,
      source: this.config.plus.forEveryone ? 'EVERYONE' : (cur?.source ?? null),
      endsAt: cur ? (await this.chainEnd(userId, cur.endsAt)).toISOString() : null,
      renews: !!cur && cur.status === 'ACTIVE' && (cur.source === 'APP_STORE' || cur.source === 'PLAY_STORE'),
      trialAvailable: this.paywall && this.config.plus.trialDays > 0 && trialUsed === 0,
      interestsPerDay: plus ? this.config.plus.interestsPerDay : this.config.circles.interestsPerDay,
      prices: PLUS_PLANS.filter((p) => this.config.plus.prices[p]).map((plan) => ({ plan, amount: this.config.plus.prices[plan]! })),
      referralDays: this.config.plus.referrals && this.paywall && !this.config.plus.forEveryone ? this.config.plus.referralDays : 0,
    };
  }

  /** When the Plus they have now ends (back-to-back periods run on), or `now` if they have none. */
  async currentEnd(userId: string, now = new Date()): Promise<Date> {
    const cur = await this.current(userId, now);
    return cur ? this.chainEnd(userId, cur.endsAt) : now;
  }

  /** Periods bought back to back (buying again while you have Plus) run on: the end of the last one. */
  private async chainEnd(userId: string, end: Date): Promise<Date> {
    const later = await this.prisma.entitlement.findMany({
      where: { userId, status: { in: ['ACTIVE', 'CANCELLED'] }, endsAt: { gt: end } },
      orderBy: { startsAt: 'asc' },
      select: { startsAt: true, endsAt: true },
    });
    for (const p of later) if (p.startsAt.getTime() <= end.getTime() && p.endsAt > end) end = p.endsAt;
    return end;
  }

  /**
   * The one-time trial: starts the first time a single who can be seen opens Discover (ADR 0065
   * §5), only while the paywall is on. Idempotent; never throws into Discover.
   */
  async startTrialIfEligible(userId: string, seen: boolean, now = new Date()): Promise<void> {
    if (!seen || !this.paywall || this.config.plus.trialDays <= 0 || this.config.plus.forEveryone) return;
    const ref = `trial:${userId}`;
    if (await this.prisma.entitlement.findUnique({ where: { externalRef: ref }, select: { id: true } })) return;
    await this.grant({ userId, source: 'TRIAL', plan: null, startsAt: now, endsAt: new Date(now.getTime() + this.config.plus.trialDays * DAY), externalRef: ref });
  }

  /**
   * Records a period of Plus. Idempotent on `externalRef` (a webhook delivered twice changes
   * nothing; a renewal with a new ref adds a period). Payment code calls this only after
   * verifying the store or provider.
   */
  async grant(g: { userId: string; source: PlusSource; plan: string | null; startsAt: Date; endsAt: Date; externalRef: string }, requestId?: string): Promise<void> {
    const existing = await this.prisma.entitlement.findUnique({ where: { externalRef: g.externalRef } });
    if (existing) {
      if (existing.userId !== g.userId) return; // a reference is never moved to someone else
      if (existing.endsAt.getTime() !== g.endsAt.getTime()) {
        await this.prisma.entitlement.update({ where: { id: existing.id }, data: { endsAt: g.endsAt } });
      }
      return;
    }
    try {
      await this.prisma.entitlement.create({ data: g });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return; // raced with itself
      throw e;
    }
    await this.audit.record({ actorType: g.source === 'STAFF' ? 'ADMIN' : 'SYSTEM', action: 'plus.granted', targetType: 'user', targetId: g.userId, metadata: { source: g.source, plan: g.plan, days: Math.round((g.endsAt.getTime() - g.startsAt.getTime()) / DAY) }, requestId });
  }

  /** The store or provider says it won't renew (still Plus to the end) or was refunded (ends now). */
  async endByRef(externalRef: string, how: 'CANCELLED' | 'REVOKED', requestId?: string): Promise<void> {
    const row = await this.prisma.entitlement.findUnique({ where: { externalRef } });
    if (!row || row.status === 'REVOKED') return;
    await this.prisma.entitlement.update({ where: { id: row.id }, data: { status: how } });
    await this.audit.record({ actorType: 'SYSTEM', action: how === 'REVOKED' ? 'plus.revoked' : 'plus.cancelled', targetType: 'user', targetId: row.userId, metadata: { source: row.source }, requestId });
  }

  /**
   * Founding members (ADR 0065 §6): everyone who joined before `cutoff` gets FOUNDING_PLUS_DAYS
   * of Plus. Run once, by the team, when the paywall is first switched on. Idempotent.
   */
  async grantFounding(cutoff: Date, now = new Date()): Promise<number> {
    const days = this.config.plus.foundingDays;
    if (days <= 0) return 0;
    const users = await this.prisma.user.findMany({
      where: { createdAt: { lt: cutoff }, status: { not: 'DELETED' }, reviewDemo: false, roles: { none: { role: { in: [...ADMIN_ROLES] } } } },
      select: { id: true },
    });
    let n = 0;
    for (const u of users) {
      const ref = `founding:${u.id}`;
      if (await this.prisma.entitlement.findUnique({ where: { externalRef: ref }, select: { id: true } })) continue;
      await this.grant({ userId: u.id, source: 'FOUNDING', plan: null, startsAt: now, endsAt: new Date(now.getTime() + days * DAY), externalRef: ref });
      n++;
    }
    return n;
  }
}
