import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Optional,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { AppleSignInResponse, SignInResponse } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AppError } from '../common/app-error';
import { requestIdOf, type AppRequest } from '../common/request-context';
import { AuthService } from './auth.service';
import { Public } from './decorators';
import { AppleSignInDto, CompleteAppleSignInDto } from './dto';
import { AppleTokensService } from './apple/apple-tokens.service';
import { APPLE_PROVIDER, type AppleProvider } from './apple/apple-provider';
import { deliverSession } from './session-transport';
import { SessionService } from './session.service';

/**
 * Sign in with Apple (ADR 0035). Apple's own sheet runs on the phone, so the person never leaves
 * the app. The app sends the identity token and its raw nonce; a new account then waits for the
 * person's consent exactly like Google (ADR 0029). Only the email scope is ever requested.
 */
@ApiTags('auth')
@Public()
@Controller('auth/apple')
export class AppleAuthController {
  private readonly logger = new Logger(AppleAuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly tokens: AppleTokensService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional() @Inject(APPLE_PROVIDER) private readonly apple: AppleProvider | null,
  ) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('native')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Member app: sign in with an Apple identity token.' })
  async signIn(
    @Body() dto: AppleSignInDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AppleSignInResponse> {
    if (!this.apple || this.config.apple.mode === 'off') {
      throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Sign in with Apple is not available.');
    }
    let identity;
    try {
      identity = await this.apple.verify(dto.identityToken, dto.nonce);
    } catch (err) {
      this.logger.warn({ err: (err as Error).message }, 'Apple sign-in rejected');
      throw failed();
    }
    // A token signs in once: a copy taken in transit can't be replayed before it expires.
    if (!(await this.auth.consumeIdentityToken(dto.identityToken))) {
      this.logger.warn('Apple sign-in token replayed');
      throw failed();
    }
    const outcome = await this.auth.signInWithSocial('APPLE', identity, dto.deviceLabel, requestIdOf(req));
    // Kept only so deleting the account can revoke it (guideline 5.1.1(v)); never blocks sign-in.
    if (dto.authorizationCode && (outcome.kind === 'ok' || outcome.kind === 'pending')) {
      void this.tokens.store(this.auth.socialSubHash('APPLE', identity.sub), dto.authorizationCode);
    }
    switch (outcome.kind) {
      case 'ok':
        return { status: 'ok', ...deliverSession(req, res, outcome.token, this.config, this.sessions.ttlMs) };
      case 'pending': {
        const view = await this.auth.pendingGoogle(outcome.pendingToken);
        return { status: 'pending', pendingToken: outcome.pendingToken, emailMasked: view?.emailMasked ?? '' };
      }
      case 'conflict':
        throw new AppError(
          HttpStatus.CONFLICT,
          'APPLE_ACCOUNT_CONFLICT',
          'That email is linked to a different Apple account. Sign in with an email code instead.',
        );
      case 'unavailable':
        throw new AppError(HttpStatus.FORBIDDEN, 'ACCOUNT_UNAVAILABLE', "This account can't sign in right now.");
      case 'no_email':
        throw failed();
    }
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('native/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Member app: create the account after consent; returns a session.' })
  async complete(
    @Body() dto: CompleteAppleSignInDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SignInResponse> {
    const result = await this.auth.completeGoogleSignIn(dto.pendingToken, dto, requestIdOf(req));
    const delivered = deliverSession(req, res, result.token, this.config, this.sessions.ttlMs);
    return { user: result.me, isNewAccount: result.isNewAccount, ...delivered };
  }
}

const failed = () =>
  new AppError(HttpStatus.UNAUTHORIZED, 'APPLE_SIGN_IN_FAILED', "Apple sign-in didn't finish. Please try again.");
