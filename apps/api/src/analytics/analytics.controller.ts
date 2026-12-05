import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { AnalyticsReport } from '@alarina/shared';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { AnalyticsService } from './analytics.service';

export class AnalyticsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(10)
  from?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  to?: string;
}

/** Privacy-safe pilot metrics: ANALYST and SUPER_ADMIN only (CLAUDE.md §5.4, §6.14). */
@ApiTags('admin')
@Roles('ANALYST', 'SUPER_ADMIN')
@Controller('admin/analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  @ApiOperation({ summary: 'Pilot funnel and safety aggregates. Small groups are suppressed.' })
  report(
    @CurrentAuth() auth: AuthContext,
    @Query() q: AnalyticsQueryDto,
    @Req() req: AppRequest,
  ): Promise<AnalyticsReport> {
    return this.analytics.report(auth.userId, q, requestIdOf(req));
  }
}
