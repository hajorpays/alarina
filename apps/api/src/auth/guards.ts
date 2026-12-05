import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { isAdminRole, type Role } from '@alarina/shared';
import { AppError } from '../common/app-error';
import type { AppRequest } from '../common/request-context';
import { IS_PUBLIC, REQUIRED_ROLES } from './decorators';
import { SessionService } from './session.service';
import { sessionTokenFrom } from './session-transport';

/** Global guard: every route requires a valid session unless marked @Public(). */
@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AppRequest>();
    const token = sessionTokenFrom(req);
    const auth = token ? await this.sessions.resolve(token) : null;
    if (!auth) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Please sign in to continue.');
    }
    req.auth = auth;
    return true;
  }
}

/** Global guard: enforces @Roles(...) when present. Runs after SessionAuthGuard. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(REQUIRED_ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const req = context.switchToHttp().getRequest<AppRequest>();
    if (req.auth && required.some((r) => req.auth!.roles.includes(r))) return true;
    throw new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', "You don't have access to this.");
  }
}

/**
 * Global guard: a staff account is for running Alarina, not for using it (ADR 0040). An account
 * holding any admin role can reach only sign-in/account, privacy-rights and staff (admin) routes; every
 * member route answers 403 STAFF_ACCOUNT, so staff can't join circles, browse members, chat or
 * enter the matching pool. Someone who works here and is also single uses a separate account.
 */
// `privacy` stays open: staff are data subjects too (export, correction, deletion).
const STAFF_AREAS = ['auth', 'admin', 'health', 'dev', 'privacy'];

@Injectable()
export class StaffAccountGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<AppRequest>();
    if (!req.auth || !req.auth.roles.some(isAdminRole)) return true;
    const path = String(Reflect.getMetadata(PATH_METADATA, context.getClass()) ?? '').replace(/^\/+/, '');
    const area = path.split('/')[0] ?? '';
    if (STAFF_AREAS.includes(area)) return true;
    throw new AppError(HttpStatus.FORBIDDEN, 'STAFF_ACCOUNT', 'Staff accounts can’t use the member app.');
  }
}
