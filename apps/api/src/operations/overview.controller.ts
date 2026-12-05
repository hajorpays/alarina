import { Controller, Get, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { OpsOverview } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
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
    const live = { status: { not: 'DELETED' as const }, deletedAt: null };
    const [members, newThisWeek, activeProfiles, openSingles, suspended, signedIn, messagesToday, circles, introductionsWaiting, matchesThisWeek, reportsOpen, verificationsToReview, pauses] =
      await Promise.all([
        p.user.count({ where: live }),
        p.user.count({ where: { ...live, createdAt: { gt: weekAgo } } }),
        p.participantProfile.count({ where: { status: 'ACTIVE', user: live } }),
        p.matchmakingPoolSetting.count({ where: { status: 'OPTED_IN', profile: { status: 'ACTIVE', user: live } } }),
        p.user.count({ where: { status: 'SUSPENDED' } }),
        p.session.groupBy({ by: ['userId'], where: { lastSeenAt: { gt: dayAgo } } }),
        p.message.count({ where: { createdAt: { gt: dayAgo } } }),
        p.circle.count(),
        p.introductionProposal.count({ where: { status: 'AWAITING_RESPONSES' } }),
        p.introductionProposal.count({ where: { status: 'CONFIRMED', confirmedAt: { gt: weekAgo } } }),
        p.report.count({ where: { status: { in: ['OPEN', 'IN_REVIEW'] } } }),
        p.verificationRecord.count({ where: { status: 'REQUIRES_REVIEW' } }),
        this.pauses.list(),
      ]);
    await this.audit.record({ actorType: 'ADMIN', actorUserId: auth.userId, action: 'admin.overview_viewed', requestId: requestIdOf(req) });
    return {
      checkedAt: now.toISOString(),
      people: { members, newThisWeek, activeProfiles, openSingles, suspended },
      activity: { signedInToday: signedIn.length, messagesToday, circles, introductionsWaiting, matchesThisWeek },
      queues: { reportsOpen, verificationsToReview },
      pauses,
    };
  }
}
