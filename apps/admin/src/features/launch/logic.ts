import { CIRCLE_GOAL, type AdminLaunchView, type LaunchGoal } from '@alarina/shared';

/** How far along a goal is, 0–1. For balance, 50% is perfect and the target is the edge of fine. */
export function goalProgress(g: LaunchGoal): number {
  if (g.value === null) return 0;
  if (g.key === 'BALANCE') return g.met ? 1 : Math.max(0, (100 - g.value) / (100 - g.target));
  return Math.min(1, g.value / g.target);
}

export function readiness(v: Pick<AdminLaunchView, 'goals'>): { met: number; total: number; ready: boolean; line: string } {
  const met = v.goals.filter((g) => g.met).length;
  const total = v.goals.length;
  const ready = met === total;
  return { met, total, ready, line: ready ? 'All three goals are met. A good day to open.' : `${met} of ${total} goals met.` };
}

/** "2 more to reach 5" */
export const toGo = (members: number): string => `${CIRCLE_GOAL - members} more to reach ${CIRCLE_GOAL}`;
