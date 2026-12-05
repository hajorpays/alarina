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
import { PasswordSignInDto, ReauthDto, RequestOtpDto, UpdateMeDto, VerifyOtpDto } from './dto';
import { resolveContact } from './contact';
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
  @Get('channels')
  @ApiOperation({ summary: 'Which contact channels are on. SMS is off in the MVP (ADR 0024).' })
  channels(): ContactChannels {
    return {
      email: true,
      sms: this.config.sms.enabled,
      google: this.config.google.mode !== 'off',
      apple: this.config.apple.mode !== 'off',
    };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('otp/request')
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
    // Email and password only: a code by itself never signs anyone in. Checked before the code,
    // so the answer is the same whether or not the address has an account.
    if (contact.kind === 'EMAIL' && dto.newPassword === undefined && !this.config.password.codeSignIn) {
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'PASSWORD_REQUIRED',
        'Sign in with your email and password.',
      );
    }
    const result = await this.auth.verifyAndSignIn(
      {
        contact,
        code: dto.code,
        acceptTerms: dto.acceptTerms,
        confirmAdult: dto.confirmAdult,
        deviceLabel: dto.deviceLabel,
        newPassword: dto.newPassword,
      },
      requestIdOf(req),
    );
    const delivered = deliverSession(req, res, result.token, this.config, this.sessions.ttlMs);
    return { user: result.me, isNewAccount: result.isNewAccount, ...delivered };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('password/sign-in')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Sign in with email and password (ADR 0029). Every failure returns the same INVALID_CREDENTIALS.',
  })
  async passwordSignIn(
    @Body() dto: PasswordSignInDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SignInResponse> {
    const result = await this.auth.signInWithPassword(dto, requestIdOf(req));
    const delivered = deliverSession(req, res, result.token, this.config, this.sessions.ttlMs);
    return { user: result.me, isNewAccount: result.isNewAccount, ...delivered };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('reauth')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Confirm it's you with your password: a fresh session replaces this one (ADR 0020)." })
  async reauth(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: ReauthDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SignInResponse> {
    const result = await this.auth.reauthenticate(auth.userId, auth.sessionId, dto.password, dto.deviceLabel, requestIdOf(req));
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
