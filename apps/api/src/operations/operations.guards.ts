import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PausableSurface } from '@alarina/shared';
import { AppError } from '../common/app-error';
import type { AppRequest } from '../common/request-context';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { PAUSABLE, PausesService } from './pauses.service';

export const RECENT_SIGN_IN = 'recentSignIn';
/**
 * Step-up for sensitive staff actions (ADR 0020): the session must have been created within
 * REAUTH_MINUTES, the same rule as account deletion. Signing in again satisfies it.
 */
export const RecentSignIn = () => SetMetadata(RECENT_SIGN_IN, true);

/** Global guard, after RolesGuard: refuses paused surfaces with 503. */
@Injectable()
export class PauseGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly pauses: PausesService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const surface = this.reflector.getAllAndOverride<PausableSurface | undefined>(PAUSABLE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (surface) await this.pauses.assertOpen(surface);
    return true;
  }
}

/** Global guard, after RolesGuard: enforces @RecentSignIn(). */
@Injectable()
export class RecentSignInGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<boolean | undefined>(RECENT_SIGN_IN, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;
    const auth = context.switchToHttp().getRequest<AppRequest>().auth;
    const limit = this.config.safety.reauthMinutes * 60_000;
    if (auth && Date.now() - auth.signedInAt.getTime() <= limit) return true;
    throw new AppError(
      HttpStatus.FORBIDDEN,
      'REAUTH_REQUIRED',
      'For your security, please sign in again before doing this.',
    );
  }
}
