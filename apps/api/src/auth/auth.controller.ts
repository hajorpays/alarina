import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  SESSION_COOKIE,
  type MeResponse,
  type OtpRequestResponse,
  type SessionSummary,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { AuthService } from './auth.service';
import { CurrentAuth, Public } from './decorators';
import { RequestOtpDto, VerifyOtpDto } from './dto';
import { SessionService } from './session.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('otp/request')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Request a sign-in code. Response is identical for new and existing numbers.',
  })
  async requestOtp(@Body() dto: RequestOtpDto): Promise<OtpRequestResponse> {
    await this.auth.requestCode(dto.phone);
    return {
      message: 'If this number can receive messages, a code is on its way.',
      resendAfterSeconds: this.config.otp.resendSeconds,
    };
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify a sign-in code; sets the session cookie.' })
  async verifyOtp(
    @Body() dto: VerifyOtpDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: MeResponse; isNewAccount: boolean }> {
    const result = await this.auth.verifyAndSignIn(dto, requestIdOf(req));
    res.cookie(SESSION_COOKIE, result.token, {
      httpOnly: true,
      secure: this.config.env !== 'development' && this.config.env !== 'test',
      sameSite: 'lax',
      path: '/',
      maxAge: this.sessions.ttlMs,
    });
    return { user: result.me, isNewAccount: result.isNewAccount };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.sessions.revoke(auth.sessionId, 'logout');
    await this.audit.record({
      actorType: 'USER',
      actorUserId: auth.userId,
      action: 'auth.logout',
      targetType: 'session',
      targetId: auth.sessionId,
      requestId: requestIdOf(req),
    });
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign out of every device.' })
  async logoutAll(
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const count = await this.sessions.revokeAll(auth.userId, 'logout_all');
    await this.audit.record({
      actorType: 'USER',
      actorUserId: auth.userId,
      action: 'auth.logout_all',
      metadata: { sessionsRevoked: count },
      requestId: requestIdOf(req),
    });
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  @Get('me')
  async me(@CurrentAuth() auth: AuthContext): Promise<MeResponse> {
    return this.auth.me(auth.userId);
  }

  @Get('sessions')
  async listSessions(@CurrentAuth() auth: AuthContext): Promise<SessionSummary[]> {
    const rows = await this.sessions.listActive(auth.userId);
    return rows.map((s) => ({
      id: s.id,
      deviceLabel: s.deviceLabel,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      current: s.id === auth.sessionId,
    }));
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeSession(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: AppRequest,
  ): Promise<void> {
    // Object-level authorisation: other users' sessions are indistinguishable from non-existent ones.
    if (!(await this.sessions.revokeOwn(auth.userId, id))) {
      throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Session not found.');
    }
    await this.audit.record({
      actorType: 'USER',
      actorUserId: auth.userId,
      action: 'auth.session_revoked',
      targetType: 'session',
      targetId: id,
      requestId: requestIdOf(req),
    });
  }
}
