import { CanActivate, ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE, CLIENT_HEADER_VALUE_NATIVE } from '@alarina/shared';
import { IS_EXTERNAL_CALLBACK } from '../auth/decorators';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AppError } from './app-error';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence-in-depth (ADR 0011): state-changing requests must carry a custom header.
 * Browsers cannot attach custom headers cross-site without a CORS preflight, which our
 * strict origin allow-list rejects. Combined with SameSite=Lax session cookies.
 * A browser request whose Origin isn't one of ours (including "null", which sandboxed frames send)
 * is refused outright too (ADR 0050). The native app sends no Origin.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly origins: Set<string>;

  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.origins = new Set(config.webOrigins);
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    // Signed provider callbacks (ADR 0047) authenticate themselves and send no app header.
    if (this.reflector.getAllAndOverride<boolean>(IS_EXTERNAL_CALLBACK, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const origin = req.header('origin');
    if (origin !== undefined && !this.origins.has(origin)) {
      throw new AppError(HttpStatus.FORBIDDEN, 'CSRF_HEADER_MISSING', 'Request blocked.');
    }
    const client = req.header(CLIENT_HEADER);
    if (client === CLIENT_HEADER_VALUE || client === CLIENT_HEADER_VALUE_NATIVE) return true;
    throw new AppError(HttpStatus.FORBIDDEN, 'CSRF_HEADER_MISSING', 'Request blocked.');
  }
}
