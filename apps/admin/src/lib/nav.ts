import type { Role } from '@alarina/shared';

export type IconKey =
  | 'overview'
  | 'members'
  | 'recommenders'
  | 'safety'
  | 'verification'
  | 'support'
  | 'circles'
  | 'launch'
  | 'analytics'
  | 'operations'
  | 'system'
  | 'audit'
  | 'staff'
  | 'settings';

export interface NavItem {
  href: string;
  label: string;
  icon: IconKey;
  /** Who sees it. Mirrors the API's @Roles on the routes the section calls; the API still decides. */
  roles: readonly Role[] | 'any';
}

/** The icon rail, top to bottom. Settings sits apart at the bottom. */
export const NAV: readonly NavItem[] = [
  { href: '/', label: 'Overview', icon: 'overview', roles: 'any' },
  { href: '/members', label: 'Members', icon: 'members', roles: ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'SUPPORT_AGENT', 'SAFETY_REVIEWER'] },
  { href: '/recommenders', label: 'Recommenders', icon: 'recommenders', roles: ['SUPER_ADMIN', 'OPERATIONS_ADMIN'] },
  { href: '/safety', label: 'Safety', icon: 'safety', roles: ['SAFETY_REVIEWER', 'SUPER_ADMIN'] },
  { href: '/verification', label: 'Verification', icon: 'verification', roles: ['VERIFICATION_REVIEWER'] },
  { href: '/support', label: 'Support', icon: 'support', roles: ['SUPPORT_AGENT', 'OPERATIONS_ADMIN', 'SUPER_ADMIN'] },
  { href: '/circles', label: 'Circles', icon: 'circles', roles: ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'SAFETY_REVIEWER'] },
  { href: '/launch', label: 'Launch', icon: 'launch', roles: ['SUPER_ADMIN', 'OPERATIONS_ADMIN'] },
  { href: '/analytics', label: 'Analytics', icon: 'analytics', roles: ['ANALYST', 'SUPER_ADMIN', 'OPERATIONS_ADMIN'] },
  { href: '/operations', label: 'Operations', icon: 'operations', roles: ['SUPER_ADMIN', 'OPERATIONS_ADMIN'] },
  { href: '/system', label: 'System', icon: 'system', roles: ['SUPER_ADMIN', 'OPERATIONS_ADMIN'] },
  { href: '/audit', label: 'Audit log', icon: 'audit', roles: ['SUPER_ADMIN'] },
  { href: '/staff', label: 'Staff', icon: 'staff', roles: ['SUPER_ADMIN'] },
];

export const SETTINGS_ITEM: NavItem = { href: '/settings', label: 'Settings', icon: 'settings', roles: 'any' };

export function allowed(item: NavItem, roles: readonly Role[]): boolean {
  return item.roles === 'any' || item.roles.some((r) => roles.includes(r));
}

export function isActive(path: string, href: string): boolean {
  return href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);
}
