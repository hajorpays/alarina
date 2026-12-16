import { ADMIN_ID_PREFIX_MIN, ADMIN_ROLES, isAdminRole, type AdminMemberRow, type AdminRole, type Role } from '@alarina/shared';

/** What each staff role can reach, in plain words (least privilege, CLAUDE.md §5.4). */
export const ROLE_ACCESS: Record<AdminRole, { title: string; can: string; never: string }> = {
  SUPER_ADMIN: {
    title: 'Super admin',
    can: 'Everything staff can do, plus roles, the audit log and resetting authenticators.',
    never: 'Keep this to as few people as possible.',
  },
  OPERATIONS_ADMIN: {
    title: 'Operations',
    can: 'Pause switches, matching runs, invitation and introduction lists, circles, member lookup, support and analytics.',
    never: 'No chats, photos, ID evidence or matchmaking answers.',
  },
  VERIFICATION_REVIEWER: {
    title: 'Verification',
    can: 'The ID check queue: decides checks the provider couldn’t settle.',
    never: 'Sees results and references, never the documents themselves.',
  },
  SAFETY_REVIEWER: {
    title: 'Safety',
    can: 'Reports, appeals, suspensions and removal from matching. Report media only inside an opened case.',
    never: 'Never learns who reported whom beyond the case.',
  },
  SUPPORT_AGENT: {
    title: 'Support',
    can: 'Help requests, member lookup and signing someone out on every device.',
    never: 'No safety history details, ID checks or matchmaking answers.',
  },
  ANALYST: {
    title: 'Analyst',
    can: 'Privacy-safe totals and trends. Small numbers stay hidden.',
    never: 'No people, ids or member lookup.',
  },
};

/** Staff roles a person holds, in the kit's order. */
export function adminRolesOf(roles: readonly Role[]): AdminRole[] {
  return ADMIN_ROLES.filter((r) => roles.includes(r));
}

/**
 * Merges the per-role staff lists into one roster: each person once, super admins first, then by
 * first name. Pages may overlap because one person can hold several roles.
 */
export function mergeRoster(lists: readonly (readonly AdminMemberRow[] | undefined)[]): AdminMemberRow[] {
  const byId = new Map<string, AdminMemberRow>();
  for (const list of lists) for (const row of list ?? []) if (!byId.has(row.id)) byId.set(row.id, row);
  const rank = (r: AdminMemberRow) => {
    const held = adminRolesOf(r.roles);
    const first = held[0];
    return first ? ADMIN_ROLES.indexOf(first) : ADMIN_ROLES.length;
  };
  return [...byId.values()].sort((a, b) => rank(a) - rank(b) || (a.firstName ?? '').localeCompare(b.firstName ?? '') || a.id.localeCompare(b.id));
}

/**
 * Why a lookup can't be sent yet, or null when it's fine. Mirrors the API's rule: a whole email
 * address, or at least the first 8 characters of an account id — never a name.
 */
export function lookupProblem(text: string): string | null {
  const t = text.trim();
  if (!t) return 'Enter an email address or an account id.';
  if (t.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? null : 'Enter the whole email address.';
  const hex = t.toLowerCase();
  if (!/^[0-9a-f-]+$/.test(hex)) return 'Search by email or account id, never by name.';
  if (hex.replace(/-/g, '').length < ADMIN_ID_PREFIX_MIN) return `Enter at least the first ${ADMIN_ID_PREFIX_MIN} characters of the id.`;
  return null;
}

export type RoleChange = { kind: 'grant' | 'revoke'; role: AdminRole };

/** A reason the change can't be made, matching the API's own refusals; null when allowed. */
export function blockedReason(change: RoleChange, targetId: string, selfId: string): string | null {
  if (change.kind === 'revoke' && change.role === 'SUPER_ADMIN' && targetId === selfId) {
    return 'Another super admin has to remove your super-admin role.';
  }
  return null;
}

/** The plain-words effect for the confirmation dialog. */
export function changeEffect(change: RoleChange, currentRoles: readonly Role[], name: string): string {
  const title = ROLE_ACCESS[change.role].title;
  const staffNow = currentRoles.some(isAdminRole);
  if (change.kind === 'grant') {
    const base = `${name} gets ${title} access straight away: ${ROLE_ACCESS[change.role].can}`;
    return staffNow ? base : `${base} This account becomes staff-only and can no longer use the MyAlárinà app as a member.`;
  }
  const left = currentRoles.filter((r) => isAdminRole(r) && r !== change.role);
  const base = `${name} loses ${title} access straight away.`;
  return left.length ? base : `${base} They will no longer be staff, and the account can use the member app again.`;
}
