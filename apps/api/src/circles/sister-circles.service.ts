import { HttpStatus, Injectable } from '@nestjs/common';
import { band, SISTER_ASK_OPEN_DAYS, SISTER_CIRCLE_DAYS, type MyCircleView, type SisterOption } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { CirclesService } from './circles.service';
import { circleInclude, coverOf, DAY, FALLBACK_NAME, friends, isOpen, liveFor, nameOf } from './sister-links';

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const busy = (message: string) => new AppError(HttpStatus.CONFLICT, 'SISTER_BUSY', message);

/**
 * Sister circles (ADR 0061). A coordinator asks a friend's open circle to be their sister circle
 * for a week; it starts only when the friend says yes, and either of them can end it. While it
 * runs, each circle's members browse the other's members who are shown to visitors and haven't
 * stepped out, under every hard rule. A circle has one sister circle at a time.
 */
@Injectable()
export class SisterCirclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly circles: CirclesService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Friends' open circles you could ask, minus any already tied up with a sister circle. */
  async options(ownerId: string, circleId: string | undefined, now = new Date()): Promise<SisterOption[]> {
    if (!circleId) throw notFound();
    const mine = await this.prisma.circle.findFirst({ where: { id: circleId, ownerId } });
    if (!mine) throw notFound();
    const rows = await this.prisma.friendship.findMany({
      where: { status: 'ACCEPTED', OR: [{ lowId: ownerId }, { highId: ownerId }] },
      select: { lowId: true, highId: true },
    });
    const friendIds = rows.map((f) => (f.lowId === ownerId ? f.highId : f.lowId));
    if (!friendIds.length) return [];
    const blocks = await this.prisma.block.findMany({
      where: { OR: [{ blockerId: ownerId, blockedId: { in: friendIds } }, { blockedId: ownerId, blockerId: { in: friendIds } }] },
      select: { blockerId: true, blockedId: true },
    });
    const blocked = new Set(blocks.flatMap((b) => [b.blockerId, b.blockedId]));
    const circles = await this.prisma.circle.findMany({
      where: { ownerId: { in: friendIds.filter((id) => !blocked.has(id)) }, visibility: { not: 'PRIVATE' } },
      include: circleInclude,
      orderBy: { createdAt: 'asc' },
    });
    const out: SisterOption[] = [];
    for (const c of circles) {
      if (!isOpen(c)) continue;
      if (await this.prisma.sisterCircle.count({ where: liveFor(c.id, now) })) continue;
      out.push({
        circleId: c.id,
        circleName: nameOf(c, c.owner.preferredName),
        ownerName: c.owner.preferredName ?? FALLBACK_NAME,
        cover: coverOf(c.cover),
        membersBand: band(c._count.members),
      });
    }
    return out;
  }

  /** Ask a friend's circle to be your circle's sister circle. It starts when they say yes. */
  async propose(ownerId: string, circleId: string, sisterCircleId: string, requestId?: string): Promise<MyCircleView> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      for (const id of [circleId, sisterCircleId].sort()) await lockKey(tx, `sister:${id}`);
      const [mine, theirs] = await Promise.all([
        tx.circle.findFirst({ where: { id: circleId, ownerId }, include: circleInclude }),
        tx.circle.findUnique({ where: { id: sisterCircleId }, include: circleInclude }),
      ]);
      if (!mine) throw notFound();
      // Only a friend's circle you could see: never private, never one that isn't open yet.
      if (!theirs || theirs.ownerId === ownerId || theirs.visibility === 'PRIVATE' || !isOpen(theirs)) throw notFound();
      if (!(await friends(tx, ownerId, theirs.ownerId))) throw notFound();
      if (!isOpen(mine)) {
        throw new AppError(HttpStatus.CONFLICT, 'CIRCLE_NOT_OPEN', 'Your circle needs two singles in it first.');
      }
      if (await tx.sisterCircle.count({ where: liveFor(circleId, now) })) throw busy('This circle already has a sister circle.');
      if (await tx.sisterCircle.count({ where: liveFor(sisterCircleId, now) })) {
        throw busy(`${nameOf(theirs, theirs.owner.preferredName)} can’t take a sister circle right now.`);
      }
      const row = await tx.sisterCircle.create({
        data: { fromCircleId: circleId, toCircleId: sisterCircleId, expiresAt: new Date(now.getTime() + SISTER_ASK_OPEN_DAYS * DAY) },
      });
      await this.notifications.record(tx, [theirs.ownerId], 'CIRCLE_UPDATE', row.id);
      await this.log(tx, ownerId, 'circle.sister_proposed', row.id, requestId);
    });
    return (await this.circles.mine(ownerId, circleId))!;
  }

  /** Say yes (it runs for a week from now) or "Not now" (the friend who asked keeps seeing "Waiting"). */
  async respond(ownerId: string, linkId: string, accept: boolean, requestId?: string): Promise<MyCircleView> {
    const now = new Date();
    const circleId = await this.prisma.$transaction(async (tx) => {
      const l = await tx.sisterCircle.findFirst({
        where: { id: linkId, status: 'PROPOSED', expiresAt: { gt: now }, toCircle: { ownerId } },
        include: { fromCircle: { include: circleInclude }, toCircle: { include: circleInclude } },
      });
      if (!l) throw notFound();
      for (const id of [l.fromCircleId, l.toCircleId].sort()) await lockKey(tx, `sister:${id}`);
      if (!accept) {
        await tx.sisterCircle.update({ where: { id: l.id }, data: { status: 'DECLINED' } });
        await this.log(tx, ownerId, 'circle.sister_declined', l.id, requestId);
        return l.toCircleId;
      }
      if (!(await friends(tx, ownerId, l.fromCircle.ownerId))) throw notFound();
      if (!isOpen(l.fromCircle) || !isOpen(l.toCircle)) {
        throw new AppError(HttpStatus.CONFLICT, 'CIRCLE_NOT_OPEN', 'Both circles need two singles in them first.');
      }
      const started = await tx.sisterCircle.updateMany({
        where: { id: l.id, status: 'PROPOSED' },
        data: { status: 'ACTIVE', startedAt: now, expiresAt: new Date(now.getTime() + SISTER_CIRCLE_DAYS * DAY) },
      });
      if (!started.count) throw notFound();
      // Everyone taking part is told it's on (ADR 0061), with the usual discreet text.
      const members = await tx.circleMember.findMany({
        where: { circleId: { in: [l.fromCircleId, l.toCircleId] }, status: 'ACTIVE', sisterOptOut: false },
        select: { userId: true },
      });
      const told = [...new Set([l.fromCircle.ownerId, ...members.map((m) => m.userId)])];
      await this.notifications.record(tx, told, 'CIRCLE_UPDATE', l.id);
      await this.log(tx, ownerId, 'circle.sister_started', l.id, requestId);
      return l.toCircleId;
    });
    return (await this.circles.mine(ownerId, circleId))!;
  }

  /** Withdraw your ask, or end a running sister circle (either coordinator). The app asks first. */
  async end(ownerId: string, linkId: string, requestId?: string): Promise<MyCircleView> {
    const now = new Date();
    const circleId = await this.prisma.$transaction(async (tx) => {
      const l = await tx.sisterCircle.findFirst({
        where: {
          id: linkId,
          expiresAt: { gt: now },
          OR: [
            { status: { in: ['PROPOSED', 'DECLINED'] }, fromCircle: { ownerId } },
            { status: 'ACTIVE', OR: [{ fromCircle: { ownerId } }, { toCircle: { ownerId } }] },
          ],
        },
        include: { fromCircle: { select: { ownerId: true } } },
      });
      if (!l) throw notFound();
      const ended = l.status === 'ACTIVE';
      await tx.sisterCircle.update({ where: { id: l.id }, data: { status: ended ? 'ENDED' : 'WITHDRAWN', endedAt: now } });
      await this.log(tx, ownerId, ended ? 'circle.sister_ended' : 'circle.sister_withdrawn', l.id, requestId);
      return l.fromCircle.ownerId === ownerId ? l.fromCircleId : l.toCircleId;
    });
    return (await this.circles.mine(ownerId, circleId))!;
  }

  private async log(tx: Db, userId: string, action: string, targetId: string, requestId?: string) {
    await this.audit.record({ actorType: 'USER', actorUserId: userId, action, targetType: 'circle', targetId, requestId }, tx);
  }
}
