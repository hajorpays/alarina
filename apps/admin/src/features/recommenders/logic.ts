import {
  RECOMMENDER_DECLINE_REASONS,
  RECOMMENDER_PAUSE_REASONS,
  type AdminRecommenderRow,
  type RecommenderStatus,
} from '@alarina/shared';

export const STATUS_TABS = [
  { value: 'PENDING', label: 'Waiting' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'DECLINED', label: 'Not approved' },
] as const satisfies readonly { value: RecommenderStatus; label: string }[];

export const listPath = (status: RecommenderStatus) => `/admin/recommenders?status=${status}`;
export const detailPath = (userId: string) => `/admin/recommenders/${userId}`;

export const STATUS_CHIP: Record<RecommenderStatus, { label: string; tone: 'neutral' | 'ok' | 'warn' | 'bad' | 'accent' }> = {
  PENDING: { label: 'Waiting', tone: 'accent' },
  APPROVED: { label: 'Approved', tone: 'ok' },
  PAUSED: { label: 'Paused', tone: 'warn' },
  DECLINED: { label: 'Not approved', tone: 'neutral' },
};

export const EMPTY_COPY: Record<RecommenderStatus, { title: string; text: string }> = {
  PENDING: { title: 'All caught up', text: 'New applications land here, oldest first.' },
  APPROVED: { title: 'Your first recommenders will show here', text: 'Approve an application to start the chain of trust.' },
  PAUSED: { title: 'Everyone’s in good standing', text: 'Recommenders you pause wait here until you restore them.' },
  DECLINED: { title: 'A clean slate', text: 'Applications you didn’t approve rest here. They may apply again after 30 days.' },
};

/** A readable label for a stored reason code (decline, pause or the migration's EXISTING_COORDINATOR). */
export function reasonLabel(code: string | null): string | null {
  if (!code) return null;
  if (code === 'EXISTING_COORDINATOR') return 'Ran a circle before approvals began';
  return (RECOMMENDER_DECLINE_REASONS as Record<string, string>)[code] ?? (RECOMMENDER_PAUSE_REASONS as Record<string, string>)[code] ?? code;
}

/** People they vouched for, in one short line. */
export function vouchedLine(r: Pick<AdminRecommenderRow, 'vouchedFor'>): string {
  const { circleMembers, recommendations } = r.vouchedFor;
  const total = circleMembers + recommendations;
  if (total === 0) return 'Hasn’t vouched for anyone yet';
  const parts = [
    circleMembers ? `${circleMembers} in their circles` : null,
    recommendations ? `${recommendations} recommended` : null,
  ].filter(Boolean);
  return parts.join(' · ');
}

/**
 * How the people they vouched for are doing, for a quick read of accountability. "watch" when
 * anyone they brought in is suspended or has more than one report about them.
 */
export function standing(r: Pick<AdminRecommenderRow, 'reportsAboutVouched' | 'suspendedVouched'>): { tone: 'ok' | 'warn' | 'bad'; text: string } {
  if (r.suspendedVouched > 0) {
    return { tone: 'bad', text: `${r.suspendedVouched} suspended · ${r.reportsAboutVouched} report${r.reportsAboutVouched === 1 ? '' : 's'}` };
  }
  if (r.reportsAboutVouched > 1) return { tone: 'warn', text: `${r.reportsAboutVouched} reports about people they vouched for` };
  if (r.reportsAboutVouched === 1) return { tone: 'warn', text: '1 report about someone they vouched for' };
  return { tone: 'ok', text: 'Clean record so far' };
}
