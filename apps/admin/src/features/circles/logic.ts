import { ADMIN_CIRCLE_STATES, CIRCLE_OPENS_AT, type AdminCircleDetail, type AdminCircleRow, type AdminCircleState } from '@alarina/shared';

export type Tone = 'ok' | 'warn' | 'bad' | 'accent' | 'neutral';
export type StateFilter = 'ALL' | AdminCircleState;

export const CIRCLE_STATE: Record<AdminCircleState, { label: string; tone: Tone; hint: string }> = {
  FORMING: { label: 'Forming', tone: 'warn', hint: `Fewer than ${CIRCLE_OPENS_AT} members; not visible yet` },
  OPEN: { label: 'Open', tone: 'ok', hint: 'Visible to friends or members' },
  LISTED: { label: 'Listed', tone: 'accent', hint: 'Open and in Find a Circle' },
};

export const VISIBILITY: Record<AdminCircleDetail['visibility'], string> = {
  PRIVATE: 'Members only',
  FRIENDS: 'Coordinator’s friends',
  PUBLIC: 'Anyone (listed)',
};

export function listPath(state: StateFilter): string {
  return state === 'ALL' ? '/admin/circles?limit=50' : `/admin/circles?state=${state}&limit=50`;
}

export function parseState(v: string | null): StateFilter {
  return v && (ADMIN_CIRCLE_STATES as readonly string[]).includes(v) ? (v as AdminCircleState) : 'ALL';
}

export interface CircleSummary {
  total: number;
  byState: Record<AdminCircleState, number>;
  members: number;
  sisterActive: number;
  openJoinRequests: number;
  activePasses: number;
  /** Circles with at least one join request waiting on the coordinator. */
  waiting: number;
}

/** Totals over the circles loaded so far (the list pages; it never loads everything). */
export function summarise(rows: readonly AdminCircleRow[]): CircleSummary {
  const byState: Record<AdminCircleState, number> = { FORMING: 0, OPEN: 0, LISTED: 0 };
  let members = 0;
  let sisterActive = 0;
  let openJoinRequests = 0;
  let activePasses = 0;
  let waiting = 0;
  for (const r of rows) {
    byState[r.state] += 1;
    members += r.memberCount;
    if (r.sisterCircleActive) sisterActive += 1;
    openJoinRequests += r.openJoinRequests;
    activePasses += r.activePasses;
    if (r.openJoinRequests > 0) waiting += 1;
  }
  return { total: rows.length, byState, members, sisterActive, openJoinRequests, activePasses, waiting };
}

/** Share of loaded circles in a state, 0–1 (0 when none loaded). */
export function share(s: CircleSummary, state: AdminCircleState): number {
  return s.total ? s.byState[state] / s.total : 0;
}

/** Progress toward opening for a forming circle (members / CIRCLE_OPENS_AT, capped at 1). */
export function openingProgress(memberCount: number): number {
  return Math.min(1, Math.max(0, memberCount / CIRCLE_OPENS_AT));
}

/** "2 more to open" / "Open". */
export function openingLabel(memberCount: number): string {
  const left = CIRCLE_OPENS_AT - memberCount;
  return left > 0 ? `${left} more to open` : 'Open';
}

/** A circle's own name, or null when it follows the coordinator's name. */
export function circleName(r: Pick<AdminCircleRow, 'name'>, coordinatorFirstName?: string | null): string | null {
  if (r.name?.trim()) return r.name.trim();
  if (coordinatorFirstName) return `${coordinatorFirstName}’s circle`;
  return null;
}
