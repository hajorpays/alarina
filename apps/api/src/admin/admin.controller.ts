import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { GRANTABLE_ROLES, type Role } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { CurrentAuth, Roles } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogQueryDto, GrantRoleDto } from './admin.dto';
import { RecentSignIn } from '../operations/operations.guards';

/**
 * Phase 1 admin surface: role management and audit-log review, SUPER_ADMIN only.
 * Responses are explicit DTOs — never raw user entities.
 */
@ApiTags('admin')
@Roles('SUPER_ADMIN')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Post('users/:userId/roles')
  @RecentSignIn()
  @HttpCode(HttpStatus.NO_CONTENT)
  async grantRole(
    @CurrentAuth() actor: AuthContext,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: GrantRoleDto,
    @Req() req: AppRequest,
  ): Promise<void> {
    const exists = await this.prisma.user.count({ where: { id: userId } });
    if (!exists) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'User not found.');
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.userRole.create({ data: { userId, role: dto.role, grantedById: actor.userId } });
        await this.audit.record(
          {
            actorType: 'ADMIN',
            actorUserId: actor.userId,
            action: 'admin.role_granted',
            targetType: 'user',
            targetId: userId,
            metadata: { role: dto.role },
            requestId: requestIdOf(req),
          },
          tx,
        );
      });
    } catch (e) {
      // Already held: idempotent success.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return;
      throw e;
    }
  }

  @Delete('users/:userId/roles/:role')
  @RecentSignIn()
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeRole(
    @CurrentAuth() actor: AuthContext,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Param('role') role: string,
    @Req() req: AppRequest,
  ): Promise<void> {
    if (!(GRANTABLE_ROLES as readonly string[]).includes(role)) {
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        'ROLE_NOT_GRANTABLE',
        'This role cannot be managed by administrators.',
      );
    }
    if (role === 'SUPER_ADMIN' && userId === actor.userId) {
      throw new AppError(
        HttpStatus.CONFLICT,
        'SELF_LOCKOUT',
        'You cannot remove your own super-admin role.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.userRole.deleteMany({ where: { userId, role: role as Role } });
      if (count > 0) {
        await this.audit.record(
          {
            actorType: 'ADMIN',
            actorUserId: actor.userId,
            action: 'admin.role_revoked',
            targetType: 'user',
            targetId: userId,
            metadata: { role },
            requestId: requestIdOf(req),
          },
          tx,
        );
      }
    });
  }

  @Get('audit-logs')
  async auditLogs(@Query() q: AuditLogQueryDto) {
    const rows = await this.prisma.auditLog.findMany({
      where: { action: q.action, id: q.before ? { lt: BigInt(q.before) } : undefined },
      orderBy: { id: 'desc' },
      take: q.limit ?? 50,
    });
    return rows.map((r) => ({
      id: Number(r.id),
      actorType: r.actorType,
      actorUserId: r.actorUserId,
      action: r.action,
      targetType: r.targetType,
      targetId: r.targetId,
      metadata: r.metadata,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
