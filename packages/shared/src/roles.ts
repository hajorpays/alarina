/** Non-admin capabilities. PARTICIPANT is only ever granted by the user's own activation (ADR 0011). */
export const MEMBER_ROLES = ['MATCHMAKER', 'PARTICIPANT'] as const;

/** Least-privilege administrative roles (CLAUDE.md §5.4). */
export const ADMIN_ROLES = [
  'SUPER_ADMIN',
  'OPERATIONS_ADMIN',
  'VERIFICATION_REVIEWER',
  'SAFETY_REVIEWER',
  'SUPPORT_AGENT',
  'ANALYST',
] as const;

export type MemberRole = (typeof MEMBER_ROLES)[number];
export type AdminRole = (typeof ADMIN_ROLES)[number];
export type Role = MemberRole | AdminRole;

export function isAdminRole(role: string): role is AdminRole {
  return (ADMIN_ROLES as readonly string[]).includes(role);
}

/** Admin roles that a SUPER_ADMIN may grant via the API. PARTICIPANT is deliberately excluded. */
export const GRANTABLE_ROLES: readonly Role[] = [...ADMIN_ROLES];
