import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { PlusSettingsView, PlusStatus } from '@alarina/shared';
import { CurrentAuth } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { PlusSettingsDto } from './dto';
import { PlusSettingsService } from './plus-settings.service';
import { PlusService } from './plus.service';

/** MyAlárinà Plus (ADR 0065). */
@ApiTags('plus')
@Controller('plus')
export class PlusController {
  constructor(
    private readonly plus: PlusService,
    private readonly settings: PlusSettingsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Whether you have Plus, until when, the trial, your daily Interested and web prices.' })
  status(@CurrentAuth() auth: AuthContext): Promise<PlusStatus> {
    return this.plus.status(auth.userId);
  }

  @Get('settings')
  @ApiOperation({ summary: 'Your Plus settings: Private Mode, trust filters, Travel Mode.' })
  getSettings(@CurrentAuth() auth: AuthContext): Promise<PlusSettingsView> {
    return this.settings.get(auth.userId);
  }

  @Put('settings')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Change your Plus settings. Turning one on needs Plus; turning off never does.' })
  putSettings(@CurrentAuth() auth: AuthContext, @Body() dto: PlusSettingsDto, @Req() req: AppRequest): Promise<PlusSettingsView> {
    return this.settings.update(auth.userId, dto, requestIdOf(req));
  }
}
