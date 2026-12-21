import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { InviteView } from '@alarina/shared';
import { CurrentAuth } from '../auth/decorators';
import type { AuthContext } from '../common/request-context';
import { InviteBonusService } from './invite-bonus.service';

/** Bring a friend, both get extra Interested (ADR 0071). */
@ApiTags('invite')
@Controller('invite')
export class InviteController {
  constructor(private readonly bonus: InviteBonusService) {}

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'The bring-a-friend offer: extra Interested each side gets (0 when off), what you have banked, this week’s count.' })
  view(@CurrentAuth() auth: AuthContext): Promise<InviteView> {
    return this.bonus.view(auth.userId);
  }
}
