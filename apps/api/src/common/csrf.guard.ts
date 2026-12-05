import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE, CLIENT_HEADER_VALUE_NATIVE } from '@alarina/shared';
import { AppError } from './app-error';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence-in-depth (ADR 0011): state-changing requests must carry a custom header.
 * Browsers cannot attach custom headers cross-site without a CORS preflight, which our
 * strict origin allow-list rejects. Combined with SameSite=Lax session cookies.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    const client = req.header(CLIENT_HEADER);
    if (client === CLIENT_HEADER_VALUE || client === CLIENT_HEADER_VALUE_NATIVE) return true;
    throw new AppError(HttpStatus.FORBIDDEN, 'CSRF_HEADER_MISSING', 'Request blocked.');
  }
}
