import { Controller, Get, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { OpsOverview } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { ADMIN_ROLES } from '@alarina/shared';
import { PrismaService } from '../prisma/prisma.service';
import { PausesService } from './pauses.service';

const DAY = 86_400_000;

/**
 * The operations overview (ADR 0020): counts only. No names, no ids, nothing about any one
 * person, so an operator can watch the service without seeing members.
 */
@ApiTags('admin')
@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN')
@Controller('admin/overview')
export class OverviewController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pauses: PausesService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Service health and activity at a glance. Totals only.' })
  async overview(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest): Promise<OpsOverview> {
    const now = new Date();
    const dayAgo = new Date(now.getTime() - DAY);
    const weekAgo = new Date(now.getTime() - 7 * DAY);
    const p = this.prisma;
    const notDeleted = { status: { not: 'DELETED' as const }, deletedAt: null };
    const staffRole = { some: { role: { in: [...ADMIN_ROLES] } } };
    // Members are real people: never staff, never the App Store review world (fictional people
    // only Apple's reviewer sees, ADR 0060). Those two are counted on their own below.
    const live = { ...notDeleted, reviewDemo: false, roles: { none: { role: { in: [...ADMIN_ROLES] } } } };
    const [staff, reviewDemo, members, newThisWeek, activeProfiles, openSingles, suspended, signedIn, messagesToday, circles, circlesThisWeek, introductionsWaiting, matchesThisWeek, reportsOpen, verificationsToReview, pauses] =
      await Promise.all([
        p.user.count({ where: { ...notDeleted, roles: staffRole } }),
        p.user.count({ where: { ...notDeleted, reviewDemo: true } }),
        p.user.count({ where: live }),
        p.user.count({ where: { ...live, createdAt: { gt: weekAgo } } }),
        p.participantProfile.count({ where: { status: 'ACTIVE', user: live } }),
        p.matchmakingPoolSetting.count({ where: { status: 'OPTED_IN', profile: { status: 'ACTIVE', user: live } } }),
        p.user.count({ where: { ...live, status: 'SUSPENDED' } }),
        p.session.groupBy({ by: ['userId'], where: { lastSeenAt: { gt: dayAgo }, user: live } }),
        p.message.count({ where: { createdAt: { gt: dayAgo } } }),
        p.circle.count({ where: { owner: live } }),
        // The launch goal (circles first): new circles started by real people in the last 7 days.
        p.circle.count({ where: { owner: live, createdAt: { gt: weekAgo } } }),
        p.introductionProposal.count({ where: { status: 'AWAITING_RESPONSES' } }),
        p.introductionProposal.count({ where: { status: 'CONFIRMED', confirmedAt: { gt: weekAgo } } }),
        p.report.count({ where: { status: { in: ['OPEN', 'IN_REVIEW'] } } }),
        p.verificationRecord.count({ where: { status: 'REQUIRES_REVIEW' } }),
        this.pauses.list(),
      ]);
    await this.audit.record({ actorType: 'ADMIN', actorUserId: auth.userId, action: 'admin.overview_viewed', requestId: requestIdOf(req) });
    return {
      checkedAt: now.toISOString(),
      people: { members, newThisWeek, activeProfiles, openSingles, suspended, staff, reviewDemo },
      activity: { signedInToday: signedIn.length, messagesToday, circles, circlesThisWeek, introductionsWaiting, matchesThisWeek },
      queues: { reportsOpen, verificationsToReview },
      pauses,
    };
  }
}
