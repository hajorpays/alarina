import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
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
  type ContactChannels,
  type MeResponse,
  type OtpRequestResponse,
  type SessionSummary,
  type SignInResponse,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { AuthService } from './auth.service';
import { deliverSession } from './session-transport';
import { CurrentAuth, Public } from './decorators';
import { ReauthDto, RequestOtpDto, UpdateMeDto, VerifyOtpDto } from './dto';
import { resolveContact } from './contact';
import { SessionService } from './session.service';
import { SendsEmail } from '../common/throttle';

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
  @Get('channels')
  @ApiOperation({ summary: 'Which contact channels are on. SMS is off in the MVP (ADR 0024).' })
  channels(): ContactChannels {
    return {
      email: true,
      sms: this.config.sms.enabled,
      google: this.config.google.mode !== 'off',
      apple: this.config.apple.mode !== 'off',
      plus: this.config.plus.paywall,
    };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('otp/request')
  @SendsEmail()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Request a sign-in code by email (default) or SMS. Response is identical for new and existing accounts.',
  })
  async requestOtp(@Body() dto: RequestOtpDto): Promise<OtpRequestResponse> {
    const contact = await this.auth.requestCode(dto);
    return {
      message:
        contact.kind === 'EMAIL'
          ? 'If this address can receive email, a code is on its way.'
          : 'If this number can receive messages, a code is on its way.',
      resendAfterSeconds: this.config.otp.resendSeconds,
    };
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Verify a sign-in code; sets the session cookie (web) or returns a session token (native app, ADR 0025).',
  })
  async verifyOtp(
    @Body() dto: VerifyOtpDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SignInResponse> {
    const contact = resolveContact(dto);
    const result = await this.auth.verifyAndSignIn(
      {
        contact,
        code: dto.code,
        acceptTerms: dto.acceptTerms,
        confirmAdult: dto.confirmAdult,
        deviceLabel: dto.deviceLabel,
      },
      requestIdOf(req),
    );
    const delivered = deliverSession(req, res, result.token, this.config, this.sessions.ttlMs);
    return { user: result.me, isNewAccount: result.isNewAccount, ...delivered };
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('reauth/code')
  @SendsEmail()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Confirm it's you: emails a code to your own address (ADR 0051)." })
  async reauthCode(@CurrentAuth() auth: AuthContext): Promise<void> {
    await this.auth.requestReauthCode(auth.userId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('reauth')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Confirm it's you with the emailed code: a fresh session replaces this one (ADR 0020, 0051)." })
  async reauth(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: ReauthDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SignInResponse> {
    const result = await this.auth.reauthenticate(auth.userId, auth.sessionId, dto.code, dto.deviceLabel, requestIdOf(req));
    const delivered = deliverSession(req, res, result.token, this.config, this.sessions.ttlMs);
    return { user: result.me, isNewAccount: false, ...delivered };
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

  @Patch('me')
  @ApiOperation({ summary: 'Update your preferred name (matchmaker onboarding).' })
  async updateMe(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: UpdateMeDto,
    @Req() req: AppRequest,
  ): Promise<MeResponse> {
    return this.auth.updatePreferredName(auth.userId, dto.preferredName, requestIdOf(req));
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
