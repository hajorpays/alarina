import type { Db } from '../prisma/prisma.service';

/** People a circle counts as having: members, and friends still deciding (ADR 0036). */
export const CIRCLE_PEOPLE = ['ACTIVE', 'INVITED', 'REQUESTED'] as const;

/** The fewest friends you pick to start a circle (ADR 0036). */
export const MIN_FRIENDS_TO_START = 2;

/**
 * A circle never exists without people (ADR 0036): after someone leaves or is removed, any of
 * these circles left with nobody in it is closed. Returns the ids that were closed.
 *
 * Not called when someone declines an invite: coordinators never see invites, so a circle that
 * vanished right after a "Not now" would give the decline away.
 */
export async function closeEmptyCircles(tx: Db, circleIds: string[]): Promise<string[]> {
  if (!circleIds.length) return [];
  const empty = await tx.circle.findMany({
    where: { id: { in: circleIds }, members: { none: { status: { in: [...CIRCLE_PEOPLE] } } } },
    select: { id: true },
  });
  if (empty.length) await tx.circle.deleteMany({ where: { id: { in: empty.map((c) => c.id) } } });
  return empty.map((c) => c.id);
}
