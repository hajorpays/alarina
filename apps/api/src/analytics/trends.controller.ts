import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiPropertyOptional, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import {
  ACTIVITY_METRICS,
  TREND_BUCKETS,
  TREND_METRICS,
  TREND_RANGES,
  type ActivityHeatmap,
  type ActivityMetric,
  type TrendBucket,
  type TrendMetric,
  type TrendRange,
  type TrendSeries,
} from '@alarina/shared';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { TrendsService } from './trends.service';

export class TrendsQueryDto {
  @ApiProperty({ enum: TREND_METRICS })
  @IsIn(TREND_METRICS)
  metric!: TrendMetric;

  @ApiPropertyOptional({ enum: TREND_RANGES, default: '30d' })
  @IsOptional()
  @IsIn(TREND_RANGES)
  range?: TrendRange;

  @ApiPropertyOptional({ enum: TREND_BUCKETS, default: 'day' })
  @IsOptional()
  @IsIn(TREND_BUCKETS)
  bucket?: TrendBucket;
}

export class ActivityQueryDto {
  @ApiProperty({ enum: ACTIVITY_METRICS })
  @IsIn(ACTIVITY_METRICS)
  metric!: ActivityMetric;

  @ApiPropertyOptional({ enum: TREND_RANGES, default: '30d' })
  @IsOptional()
  @IsIn(TREND_RANGES)
  range?: TrendRange;
}

/** Trends and the activity heatmap for the admin dashboard (ADR 0062). Counts only, suppressed. */
@ApiTags('admin')
@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN', 'ANALYST')
@Controller('admin/analytics')
export class TrendsController {
  constructor(private readonly trends: TrendsService) {}

  @Get('trends')
  @ApiOperation({ summary: 'One metric over time, in UTC day or week buckets. Small buckets are suppressed.' })
  series(@CurrentAuth() auth: AuthContext, @Query() q: TrendsQueryDto, @Req() req: AppRequest): Promise<TrendSeries> {
    return this.trends.trends(auth.userId, q.metric, q.range ?? '30d', q.bucket ?? 'day', requestIdOf(req));
  }

  @Get('activity')
  @ApiOperation({ summary: 'Weekday × hour (Lagos time) counts. Small cells are suppressed.' })
  activity(@CurrentAuth() auth: AuthContext, @Query() q: ActivityQueryDto, @Req() req: AppRequest): Promise<ActivityHeatmap> {
    return this.trends.activity(auth.userId, q.metric, q.range ?? '30d', requestIdOf(req));
  }
}
