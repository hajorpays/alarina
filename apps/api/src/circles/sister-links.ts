import type { Prisma } from '@prisma/client';
import { CIRCLE_COVERS, CIRCLE_OPENS_AT, type CircleCoverKey, type OwnerSisterView } from '@alarina/shared';
import type { Db } from '../prisma/prisma.service';

/** Sister circle reads shared by circles and sister-circle services (ADR 0061). */
export const DAY = 86_400_000;
export const FALLBACK_NAME = 'A friend';


export const nameOf = (c: { name: string | null }, ownerName: string | null) => c.name ?? `${ownerName ?? FALLBACK_NAME}'s Singles Circle`;
export const coverOf = (v: string | null): CircleCoverKey | null => (v && v in CIRCLE_COVERS ? (v as CircleCoverKey) : null);

export const circleInclude = {
  owner: { select: { preferredName: true } },
  _count: { select: { members: { where: { status: 'ACTIVE' as const } } } },
} satisfies Prisma.CircleInclude;
export type CircleRow = Prisma.CircleGetPayload<{ include: typeof circleInclude }>;

/**
 * Whether a circle is tied up with a sister circle right now (ADR 0061): one running, one asked
 * of it, or one it asked for. A "Not now" still ties up the circle that asked, until the ask
 * lapses, so the coordinator who asked can't tell a no from a wait.
 */
export function liveFor(circleId: string, now: Date): Prisma.SisterCircleWhereInput {
  return {
    expiresAt: { gt: now },
    OR: [
      { status: { in: ['PROPOSED', 'ACTIVE'] }, OR: [{ fromCircleId: circleId }, { toCircleId: circleId }] },
      { status: 'DECLINED', fromCircleId: circleId },
    ],
  };
}

export async function friends(db: Db, a: string, b: string): Promise<boolean> {
  const [lowId, highId] = a < b ? [a, b] : [b, a];
  const [f, blocks] = await Promise.all([
    db.friendship.count({ where: { lowId, highId, status: 'ACCEPTED' } }),
    db.block.count({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } }),
  ]);
  return f > 0 && blocks === 0;
}

export const isOpen = (c: CircleRow) => c._count.members >= CIRCLE_OPENS_AT;

/**
 * The running sister circle of each of `circleIds`, while it still holds: both circles open and
 * the two coordinators still friends who haven't blocked each other. Keyed by the asking circle.
 */
export async function activeSisters(
  db: Db,
  circleIds: string[],
  now: Date,
): Promise<Map<string, { linkId: string; circle: CircleRow; expiresAt: Date }>> {
  const out = new Map<string, { linkId: string; circle: CircleRow; expiresAt: Date }>();
  if (!circleIds.length) return out;
  const links = await db.sisterCircle.findMany({
    where: { status: 'ACTIVE', expiresAt: { gt: now }, OR: [{ fromCircleId: { in: circleIds } }, { toCircleId: { in: circleIds } }] },
    include: { fromCircle: { include: circleInclude }, toCircle: { include: circleInclude } },
  });
  for (const l of links) {
    if (!isOpen(l.fromCircle) || !isOpen(l.toCircle)) continue;
    if (!(await friends(db, l.fromCircle.ownerId, l.toCircle.ownerId))) continue;
    if (circleIds.includes(l.fromCircleId)) out.set(l.fromCircleId, { linkId: l.id, circle: l.toCircle, expiresAt: l.expiresAt });
    if (circleIds.includes(l.toCircleId)) out.set(l.toCircleId, { linkId: l.id, circle: l.fromCircle, expiresAt: l.expiresAt });
  }
  return out;
}

/** What a coordinator sees about their circle's sister circle. Never who browsed it. */
export async function ownerSisterView(db: Db, circleId: string, now: Date): Promise<OwnerSisterView | null> {
  const rows = await db.sisterCircle.findMany({
    where: liveFor(circleId, now),
    include: { fromCircle: { include: circleInclude }, toCircle: { include: circleInclude } },
    orderBy: { createdAt: 'desc' },
  });
  const l = rows.find((r) => r.status === 'ACTIVE') ?? rows[0];
  if (!l) return null;
  const mineIsFrom = l.fromCircleId === circleId;
  const other = mineIsFrom ? l.toCircle : l.fromCircle;
  return {
    id: l.id,
    status: l.status === 'ACTIVE' ? 'ACTIVE' : mineIsFrom ? 'WAITING' : 'INCOMING',
    circleId: other.id,
    circleName: nameOf(other, other.owner.preferredName),
    ownerName: other.owner.preferredName ?? FALLBACK_NAME,
    cover: coverOf(other.cover),
    expiresAt: l.expiresAt.toISOString(),
  };
}

