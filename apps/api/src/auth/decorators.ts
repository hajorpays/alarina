import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@alarina/shared';
import type { AppRequest, AuthContext } from '../common/request-context';

export const IS_PUBLIC = 'isPublic';
/** Opt a route out of session authentication. Everything is authenticated by default. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const REQUIRED_ROLES = 'requiredRoles';
/** Require at least one of the listed roles. */
export const Roles = (...roles: Role[]) => SetMetadata(REQUIRED_ROLES, roles);

/** The authenticated actor, derived from the session — never from client input. */
export const CurrentAuth = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthContext => {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    if (!req.auth) throw new Error('CurrentAuth used on a public route');
    return req.auth;
  },
);
