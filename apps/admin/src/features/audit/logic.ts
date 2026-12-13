/** Shape returned by GET /admin/audit-logs (apps/api/src/admin/admin.controller.ts). */
export interface AuditEntry {
  id: number;
  actorType: 'USER' | 'ADMIN' | 'SYSTEM';
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: unknown;
  createdAt: string;
}

/** The API's page size cap (AuditLogQueryDto @Max(200)). */
export const AUDIT_PAGE = 100;

/** Path for one page: `action` is an exact match; `before` is the last id seen (id-desc order). */
export function auditPath(action: string | undefined, before: number | null, limit = AUDIT_PAGE): string {
  const p = new URLSearchParams({ limit: String(limit) });
  const a = action?.trim();
  if (a) p.set('action', a);
  if (before != null) p.set('before', String(before));
  return `/admin/audit-logs?${p.toString()}`;
}

/** The cursor for the next page, or undefined when this page was the last (a short page). */
export function nextBefore(page: readonly Pick<AuditEntry, 'id'>[], limit = AUDIT_PAGE): number | undefined {
  if (page.length < limit) return undefined;
  const last = page[page.length - 1];
  return last && last.id > 1 ? last.id : undefined;
}

export type Category = 'staff' | 'safety' | 'privacy' | 'access' | 'matching' | 'circles' | 'other';

/** Colour per category: a tile token, so chips match the room. */
export const CATEGORY: Record<Category, { label: string; color: string }> = {
  staff: { label: 'Staff', color: 'var(--accent)' },
  safety: { label: 'Safety', color: 'var(--hue-coral)' },
  privacy: { label: 'Privacy', color: 'var(--hue-mint)' },
  access: { label: 'Sign-in', color: 'var(--hue-sky)' },
  matching: { label: 'Matching', color: 'var(--hue-sand)' },
  circles: { label: 'Circles', color: 'var(--hue-sand)' },
  other: { label: 'Other', color: 'var(--fg-faint)' },
};

const PREFIX: Record<string, Category> = {
  admin: 'staff',
  operations: 'staff',
  staff_2fa: 'staff',
  support: 'staff',
  analytics: 'staff',
  privacy: 'privacy',
  consent: 'privacy',
  account: 'privacy',
  safety: 'safety',
  report: 'safety',
  block: 'safety',
  auth: 'access',
  guest: 'access',
  verification: 'access',
  matching: 'matching',
  introduction: 'matching',
  nomination: 'matching',
  invitation: 'matching',
  participant: 'matching',
  check_in: 'matching',
  circle: 'circles',
  help: 'circles',
};

/** "admin.role_granted" → staff. Unknown prefixes are "other". */
export function categoryOf(action: string): Category {
  const prefix = action.split('.')[0] ?? '';
  return PREFIX[prefix] ?? 'other';
}

/** "admin.role_granted" → "Role granted"; keeps the raw name available for the filter. */
export function actionLabel(action: string): string {
  const rest = action.includes('.') ? action.slice(action.indexOf('.') + 1) : action;
  const words = rest.replace(/[._]/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : action;
}

/** Known action names (from the API's audit calls), offered as filter suggestions. */
export const KNOWN_ACTIONS = [
  'admin.role_granted',
  'admin.role_revoked',
  'admin.matching_run',
  'admin.member_viewed',
  'admin.members_searched',
  'admin.verification_decided',
  'admin.introductions_viewed',
  'admin.referrals_viewed',
  'admin.invitations_viewed',
  'operations.paused',
  'operations.resumed',
  'staff_2fa.reset',
  'staff_2fa.failed',
  'staff_2fa.setup_started',
  'support.signed_out_everywhere',
  'safety.appeal_decided',
  'privacy.request_updated',
  'auth.sign_in',
  'auth.logout_all',
  'account.deleted',
  'consent.withdrawn',
  'report.created',
  'matching.discovery_run',
] as const;

/** Pretty JSON for the entry sheet; `null` metadata reads as "—". */
export function metadataText(metadata: unknown): string {
  if (metadata === null || metadata === undefined) return '—';
  try {
    return JSON.stringify(metadata, null, 2);
  } catch {
    return String(metadata);
  }
}
