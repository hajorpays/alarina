import { CanActivate, ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { isAdminRole } from '@alarina/shared';
import { AppError } from '../common/app-error';
import type { AppRequest } from '../common/request-context';
import { APP_CONFIG, type AppConfig } from '../config/env';

/**
 * Global guard: every staff (admin) route needs a session that has passed the staff second factor,
 * when STAFF_2FA_REQUIRED is on. Sign-in, account and the second-factor routes themselves stay
 * open, so staff can set it up and sign out.
 */
@Injectable()
export class StaffTwoFactorGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.config.staffTwoFactorRequired || context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<AppRequest>();
    if (!req.auth || !req.auth.roles.some(isAdminRole) || req.auth.twoFactorAt) return true;
    const path = String(Reflect.getMetadata(PATH_METADATA, context.getClass()) ?? '').replace(/^\/+/, '');
    if ((path.split('/')[0] ?? '') !== 'admin') return true;
    throw new AppError(HttpStatus.FORBIDDEN, 'STAFF_2FA_REQUIRED', 'Enter a code from your authenticator app to use staff tools.');
  }
}
