import { Controller, Get, HttpCode, HttpStatus, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { MatchingService, type MatchingRunResult } from '../matching/matching.service';
import { PrismaService } from '../prisma/prisma.service';

class ListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

/**
 * Operations view of matching (CLAUDE.md §6.10 G, §6.13). Provenance only: types, statuses,
 * roles, timestamps and opaque ids — never names, notes, answers or reasons. Every read is audited.
 */
@ApiTags('admin')
@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN')
@Controller('admin')
export class MatchingAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly matching: MatchingService,
  ) {}

  private async logAccess(actor: AuthContext, action: string, req: AppRequest, count?: number) {
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: actor.userId,
      action,
      metadata: count === undefined ? undefined : { count },
      requestId: requestIdOf(req),
    });
  }

  @Get('introductions')
  async introductions(
    @CurrentAuth() actor: AuthContext,
    @Query() q: ListQueryDto,
    @Req() req: AppRequest,
  ) {
    const rows = await this.prisma.introductionProposal.findMany({
      include: {
        parties: {
          select: { userId: true, nominationId: true, response: true, respondedAt: true },
        },
        facilitators: { select: { userId: true, role: true, createdAt: true } },
        _count: { select: { disclosureEvents: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: q.limit ?? 50,
    });
    await this.logAccess(actor, 'admin.introductions_viewed', req, rows.length);
    return rows.map((p) => ({
      id: p.id,
      type: p.type,
      status: p.status,
      engineVersion: p.engineVersion,
      candidateId: p.candidateId,
      referralId: p.referralId,
      createdAt: p.createdAt.toISOString(),
      activatedAt: p.activatedAt?.toISOString() ?? null,
      confirmedAt: p.confirmedAt?.toISOString() ?? null,
      closedAt: p.closedAt?.toISOString() ?? null,
      expiresAt: p.expiresAt.toISOString(),
      parties: p.parties.map((x) => ({
        userId: x.userId,
        joined: Boolean(x.userId),
        fromNomination: Boolean(x.nominationId),
        response: x.response,
        respondedAt: x.respondedAt?.toISOString() ?? null,
      })),
      facilitators: p.facilitators.map((f) => ({
        userId: f.userId,
        role: f.role,
        createdAt: f.createdAt.toISOString(),
      })),
      disclosureEvents: p._count.disclosureEvents,
    }));
  }

  @Get('network-referrals')
  async referrals(
    @CurrentAuth() actor: AuthContext,
    @Query() q: ListQueryDto,
    @Req() req: AppRequest,
  ) {
    const rows = await this.prisma.networkReferral.findMany({
      orderBy: { createdAt: 'desc' },
      take: q.limit ?? 50,
      include: { proposal: { select: { id: true } } },
    });
    await this.logAccess(actor, 'admin.referrals_viewed', req, rows.length);
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      status: r.status,
      referrerId: r.referrerId,
      subjectId: r.subjectId,
      recipientId: r.recipientId,
      parentId: r.parentId,
      proposalId: r.proposal?.id ?? null,
      createdAt: r.createdAt.toISOString(),
      respondedAt: r.respondedAt?.toISOString() ?? null,
      closedAt: r.closedAt?.toISOString() ?? null,
      expiresAt: r.expiresAt.toISOString(),
    }));
  }

  @Post('matching/run')
  @Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run expiry, activation and discovery now (normally scheduled).' })
  async run(@CurrentAuth() actor: AuthContext, @Req() req: AppRequest): Promise<MatchingRunResult> {
    const result = await this.matching.tick();
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: actor.userId,
      action: 'admin.matching_run',
      metadata: { proposed: result.proposed, activated: result.activated, expired: result.expired },
      requestId: requestIdOf(req),
    });
    return result;
  }
}
