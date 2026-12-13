import type { Role } from '@alarina/shared';

/**
 * Members use the app (the phone app, or its web build in a browser); this website keeps only the
 * landing, legal, link and guest pages and the staff tools. `NEXT_PUBLIC_MEMBER_APP_URL` is the
 * web build's origin; unset outside development, member links fall back to the landing page.
 */
const BASE = (
  process.env.NEXT_PUBLIC_MEMBER_APP_URL ??
  (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:8081')
).replace(/\/+$/, '');

/** A path in the member app, e.g. memberAppUrl('/refer'). */
export function memberAppUrl(path = '/'): string {
  return BASE ? `${BASE}${path.startsWith('/') ? path : `/${path}`}` : '/';
}

/** The staff page each admin role starts on, in order of preference. */
const STAFF_HOME: [Role, string][] = [
  ['SUPER_ADMIN', '/operations'],
  ['OPERATIONS_ADMIN', '/operations'],
  ['SAFETY_REVIEWER', '/safety'],
  ['VERIFICATION_REVIEWER', '/review'],
  ['SUPPORT_AGENT', '/support'],
  ['ANALYST', '/analytics'],
];

/** Where someone goes after signing in on this website: staff to their tools, members to the app. */
export function homeFor(roles: readonly Role[]): string {
  return STAFF_HOME.find(([role]) => roles.includes(role))?.[1] ?? memberAppUrl('/');
}
