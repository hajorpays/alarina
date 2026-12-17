import { Controller, Get, Header, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { DailyBestFitView, WeekNumbers } from '@alarina/shared';
import { CurrentAuth } from '../auth/decorators';
import type { AuthContext } from '../common/request-context';
import { DailyBestFitService } from './daily-best-fit.service';
import { PlusStatsService } from './plus-stats.service';

/** Today's Best Fit and Your week in numbers (ADR 0065 §2.2, §2.8). */
@ApiTags('plus')
@Controller('plus')
export class PlusExtrasController {
  constructor(
    private readonly bestFit: DailyBestFitService,
    private readonly stats: PlusStatsService,
  ) {}

  @Get('best-fit')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: "Today's Best Fit: Plus members get the person; free members the reasons only (no name)." })
  bestFitToday(@CurrentAuth() auth: AuthContext): Promise<DailyBestFitView> {
    return this.bestFit.view(auth.userId);
  }

  @Get('best-fit/teaser')
  @Header('Cache-Control', 'private, no-store')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: "A strongly blurred, tiny version of today's Best Fit photo (nobody can be recognised)." })
  async teaser(@CurrentAuth() auth: AuthContext): Promise<StreamableFile> {
    return new StreamableFile(await this.bestFit.teaser(auth.userId), { type: 'image/jpeg' });
  }

  @Get('week')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Your week in numbers (Plus): card showings, Interested received, most-liked photo or prompt. Under 5 is null.' })
  week(@CurrentAuth() auth: AuthContext): Promise<WeekNumbers> {
    return this.stats.week(auth.userId);
  }
}
