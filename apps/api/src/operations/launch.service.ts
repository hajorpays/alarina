import { Injectable } from '@nestjs/common';
import { ADMIN_ROLES, peopleInBand, type LaunchView } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

const KEY = 'launch.founding';
const CACHE_MS = 10_000;
const COUNT_CACHE_MS = 60_000;

/**
 * Founding Circles (ADR 0083): one switch in `feature_flags`, like the pause switches (ADR 0020).
 * Cached 10 seconds per instance, so a change reaches everyone within that time. Audited.
 */
@Injectable()
export class LaunchService {
  private cache?: { at: number; on: boolean };
  private people?: { at: number; n: number };

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** The open pool is closed: Founding Circles is on. */
  async founding(): Promise<boolean> {
    const now = Date.now();
    if (!this.cache || now - this.cache.at > CACHE_MS) {
      const row = await this.prisma.featureFlag.findUnique({ where: { key: KEY }, select: { enabled: true } });
      this.cache = { at: now, on: row?.enabled ?? false };
    }
    return this.cache.on;
  }

  /** Whether it's on for this person: the App Store review world always sees the full app (ADR 0060). */
  async foundingFor(userId: string): Promise<boolean> {
    if (!(await this.founding())) return false;
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { reviewDemo: true } });
    return !u?.reviewDemo;
  }

  async view(userId: string): Promise<LaunchView> {
    if (!(await this.foundingFor(userId))) return { founding: false, peopleIn: null };
    return { founding: true, peopleIn: peopleInBand(await this.peopleIn()) };
  }

  /** Real people who have joined: no staff, no review world, no profiles a friend set up for someone. */
  private async peopleIn(): Promise<number> {
    const now = Date.now();
    if (!this.people || now - this.people.at > COUNT_CACHE_MS) {
      const n = await this.prisma.user.count({
        where: { status: 'ACTIVE', deletedAt: null, reviewDemo: false, hostedAt: null, roles: { none: { role: { in: [...ADMIN_ROLES] } } } },
      });
      this.people = { at: now, n };
    }
    return this.people.n;
  }

  async state(): Promise<{ founding: boolean; updatedAt: string | null }> {
    const row = await this.prisma.featureFlag.findUnique({ where: { key: KEY } });
    return { founding: row?.enabled ?? false, updatedAt: row?.updatedAt.toISOString() ?? null };
  }

  async set(adminId: string, on: boolean, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.featureFlag.upsert({
        where: { key: KEY },
        create: { key: KEY, enabled: on, description: 'Founding Circles: circles first, the open pool stays closed' },
        update: { enabled: on },
      });
      await this.audit.record(
        { actorType: 'ADMIN', actorUserId: adminId, action: on ? 'launch.founding_started' : 'launch.opened', targetType: 'launch', requestId },
        tx,
      );
    });
    this.cache = undefined;
  }

  /** Test hook: forget what's cached so a change applies at once. */
  clearCache(): void {
    this.cache = undefined;
    this.people = undefined;
  }
}
