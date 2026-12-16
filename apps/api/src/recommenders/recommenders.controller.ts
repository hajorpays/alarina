import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AdminRecommenderDetail, AdminRecommenderRow, MyRecommenderStatus, RecommenderStatus } from '@alarina/shared';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { RecommenderApplyDto, RecommenderDecisionDto } from './dto';
import { RecommendersService } from './recommenders.service';

const UUID = new ParseUUIDPipe();
const STATUSES: RecommenderStatus[] = ['PENDING', 'APPROVED', 'DECLINED', 'PAUSED'];

/** Becoming a recommender (ADR 0064). */
@ApiTags('recommenders')
@Controller('recommenders')
export class RecommendersController {
  constructor(private readonly recommenders: RecommendersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Your standing as a recommender.' })
  mine(@CurrentAuth() auth: AuthContext): Promise<MyRecommenderStatus> {
    return this.recommenders.mine(auth.userId);
  }

  @Post('apply')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Ask the MyAlárinà team to approve you as a recommender.' })
  apply(@CurrentAuth() auth: AuthContext, @Body() dto: RecommenderApplyDto, @Req() req: AppRequest): Promise<MyRecommenderStatus> {
    return this.recommenders.apply(auth.userId, dto, requestIdOf(req));
  }
}

/** The recommender queue: OPERATIONS_ADMIN and SUPER_ADMIN. Every look is audited. */
@ApiTags('admin')
@Roles('OPERATIONS_ADMIN', 'SUPER_ADMIN')
@Controller('admin/recommenders')
export class RecommendersAdminController {
  constructor(private readonly recommenders: RecommendersService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest, @Query('status') status?: string): Promise<AdminRecommenderRow[]> {
    const s = STATUSES.includes(status as RecommenderStatus) ? (status as RecommenderStatus) : 'PENDING';
    return this.recommenders.adminList(auth, s, requestIdOf(req));
  }

  @Get(':userId')
  detail(@CurrentAuth() auth: AuthContext, @Param('userId', UUID) userId: string, @Req() req: AppRequest): Promise<AdminRecommenderDetail> {
    return this.recommenders.adminDetail(auth, userId, requestIdOf(req));
  }

  @Post(':userId/decision')
  @HttpCode(HttpStatus.OK)
  decide(
    @CurrentAuth() auth: AuthContext,
    @Param('userId', UUID) userId: string,
    @Body() dto: RecommenderDecisionDto,
    @Req() req: AppRequest,
  ): Promise<AdminRecommenderDetail> {
    return this.recommenders.decide(auth, userId, dto, requestIdOf(req));
  }
}
