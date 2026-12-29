import type { Db } from '../prisma/prisma.service';

/**
 * When one of two people blocks the other (ADR 0078): plans between them that haven't started go
 * at once; one that has started stops, but whoever shared it keeps their check-in, because a block
 * must never switch off someone's safety net. Kept apart from DatePlansService so the chat code
 * can call it without a circular import.
 */
export async function datePlansOnBlock(tx: Db, a: string, b: string, now = new Date()): Promise<void> {
  const between = { AND: [{ members: { some: { userId: a } } }, { members: { some: { userId: b } } }] };
  await tx.datePlan.deleteMany({ where: { status: { in: ['PROPOSED', 'CONFIRMED'] }, startsAt: { gt: now }, conversation: between } });
  await tx.datePlan.updateMany({
    where: { status: 'CONFIRMED', startsAt: { lte: now }, conversation: between },
    data: { status: 'CANCELLED', cancelledAt: now, endedAt: now },
  });
}
