import type { Db } from '../prisma/prisma.service';

/**
 * Their first sign-in with the invited address (ADR 0055): the hosted account becomes an ordinary
 * one, and they're friends with the coordinator. Runs inside the sign-in transaction; a plain
 * function so the auth module needn't depend on circles.
 */
export async function claimHostedAccount(tx: Db, userId: string): Promise<string | null> {
  const u = await tx.user.findUnique({ where: { id: userId }, select: { hostedAt: true } });
  if (!u?.hostedAt) return null;
  const now = new Date();
  await tx.user.update({ where: { id: userId }, data: { hostedAt: null } });
  const d = await tx.profileDraft.findUnique({ where: { hostedUserId: userId } });
  if (!d) return null;
  // The photo their friend chose stays as their main photo; the draft's copy goes.
  await tx.profileDraft.update({ where: { id: d.id }, data: { claimedAt: now, photoEncrypted: '', manageTokenHash: null } });
  const [lowId, highId] = [userId, d.coordinatorId].sort() as [string, string];
  await tx.friendship.upsert({
    where: { lowId_highId: { lowId, highId } },
    create: { lowId, highId, askedById: d.coordinatorId, source: 'INVITE', status: 'ACCEPTED', acceptedAt: now },
    update: { status: 'ACCEPTED', acceptedAt: now },
  });
  return d.id;
}
