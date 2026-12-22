import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { IdentityView, LoveAnswers } from '@alarina/shared';
import { LoveProfileDto } from './dto';
import { CurrentAuth } from '../auth/decorators';
import type { AuthContext } from '../common/request-context';
import { IdentityService } from './identity.service';

/** Your levels and badges (ADR 0072). Yours only; nobody else can see them. */
@ApiTags('identity')
@Controller('identity')
export class IdentityController {
  constructor(private readonly identity: IdentityService) {}

  @Get()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Your matchmaker level and badges, from your own actions only.' })
  view(@CurrentAuth() auth: AuthContext): Promise<IdentityView> {
    return this.identity.view(auth.userId);
  }

  @Get('love-profile')
  @ApiOperation({ summary: 'Your Love profile answers (yours only).' })
  loveProfile(@CurrentAuth() auth: AuthContext): Promise<LoveAnswers> {
    return this.identity.loveProfile(auth.userId);
  }

  @Put('love-profile')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Save your Love profile answers. Every question is optional.' })
  saveLoveProfile(@CurrentAuth() auth: AuthContext, @Body() dto: LoveProfileDto): Promise<LoveAnswers> {
    return this.identity.saveLoveProfile(auth.userId, dto as LoveAnswers);
  }
}
