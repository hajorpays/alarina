import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { LaunchView } from '@alarina/shared';
import { CurrentAuth } from '../auth/decorators';
import type { AuthContext } from '../common/request-context';
import { LaunchService } from './launch.service';

/** Founding Circles, as the app sees it (ADR 0083). */
@ApiTags('launch')
@Controller('launch')
export class LaunchController {
  constructor(private readonly launch: LaunchService) {}

  @Get()
  @ApiOperation({ summary: 'Whether circles come first right now, and a rounded count of people in.' })
  view(@CurrentAuth() auth: AuthContext): Promise<LaunchView> {
    return this.launch.view(auth.userId);
  }
}
