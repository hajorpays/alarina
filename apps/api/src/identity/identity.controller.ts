import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { IdentityView } from '@alarina/shared';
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
}
