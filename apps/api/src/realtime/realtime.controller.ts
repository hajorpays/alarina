import { Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { RealtimeTicket } from '@alarina/shared';
import { CurrentAuth } from '../auth/decorators';
import type { AuthContext } from '../common/request-context';
import { RealtimeService } from './realtime.service';

@ApiTags('realtime')
@Controller('realtime')
export class RealtimeController {
  constructor(private readonly realtime: RealtimeService) {}

  /**
   * A single-use, 30-second connection ticket for the real-time socket. It goes through the normal
   * session, CSRF and rate-limit checks, so the socket never depends on the cookie alone.
   */
  @Post('ticket')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Get a connection ticket for the real-time socket (ADR 0017).' })
  ticket(@CurrentAuth() auth: AuthContext): RealtimeTicket {
    return this.realtime.issueTicket(auth.sessionId);
  }
}
