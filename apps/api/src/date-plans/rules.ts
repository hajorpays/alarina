import type { DatePlan } from '@prisma/client';
import type { Db } from '../prisma/prisma.service';

/** A plan is over (for everyone but a sharer still to check in) this long after it starts. */
export const PLAN_LENGTH = 24 * 60 * 60_000;

/** Agreed, and either still on or cancelled after it began (check-ins keep going then). */
export function planRunning(plan: DatePlan, now = new Date()): boolean {
  if (!plan.confirmedAt) return false;
  if (plan.startsAt.getTime() + PLAN_LENGTH <= now.getTime()) return false;
  if (plan.status === 'CONFIRMED' || plan.status === 'ENDED') return true;
  return plan.status === 'CANCELLED' && !!plan.cancelledAt && plan.cancelledAt >= plan.startsAt;
}

/** Photos (ADR 0069 rule): a safety friend may see the date's main photo while the plan runs, and nothing more. */
export async function safetyFriendSees(db: Db, viewerId: string, subjectId: string, now = new Date()): Promise<boolean> {
  const shares = await db.datePlanShare.findMany({
    where: {
      friendId: viewerId,
      safeAt: null,
      plan: { confirmedAt: { not: null }, startsAt: { gt: new Date(now.getTime() - PLAN_LENGTH) }, conversation: { members: { some: { userId: subjectId } } } },
    },
    include: { plan: true },
  });
  return shares.some((s) => planRunning(s.plan, now));
}

