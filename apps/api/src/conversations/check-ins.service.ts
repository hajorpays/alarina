import { HttpStatus, Injectable } from '@nestjs/common';
import { CHECK_IN_COOLDOWN_DAYS, CHECK_IN_WINDOW_HOURS, type CheckInRequest } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { CryptoService } from '../crypto/crypto.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService, type Db } from '../prisma/prisma.service';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const CHECK_IN_MESSAGE = 'Can I check in?';

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const closed = () => new AppError(HttpStatus.CONFLICT, 'CHECK_IN_CLOSED', 'This check-in has closed.');
const firstName = (n?: string | null) => n?.trim().split(/\s+/)[0] || 'Someone';

/**
 * "Can I check in?" (ADR 0043). The matchmaker who suggested a match can ask, once it has run its
 * course, to check in on the two people. It opens a group chat holding only the matchmaker and the
 * question. Each of the pair is asked only if they were actually introduced (both said yes), and
 * joins only by saying yes; if nobody does within 24 hours it closes. The matchmaker sees exactly
 * the same whether the pair matched or not, until someone chooses to join; a "Not now" is never
 * shown to anyone.
 */
@Injectable()
export class CheckInsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** The matchmaker's side. Returns the open check-in if there is one. */
  async start(matchmakerId: string, proposalId: string, requestId?: string): Promise<{ conversationId: string }> {
    return this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `check-in:${proposalId}`);
      const p = await tx.introductionProposal.findFirst({
        where: { id: proposalId, facilitators: { some: { userId: matchmakerId, role: 'INITIATOR' } } },
        include: { parties: { include: { user: { select: { status: true } } } } },
      });
      if (!p) throw notFound();
      if (p.status === 'QUEUED' || p.status === 'AWAITING_RESPONSES') {
        throw new AppError(HttpStatus.CONFLICT, 'CHECK_IN_NOT_YET', 'You can check in once this match has run its course.');
      }
      const now = new Date();
      const open = await tx.conversation.findFirst({
        where: {
          kind: 'CHECK_IN',
          checkInProposalId: p.id,
          status: 'OPEN',
          members: { some: { userId: matchmakerId } },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        select: { id: true },
      });
      if (open) return { conversationId: open.id };
      const last = await tx.conversation.findFirst({
        where: { kind: 'CHECK_IN', checkInProposalId: p.id },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      const next = last ? new Date(last.createdAt.getTime() + CHECK_IN_COOLDOWN_DAYS * DAY) : null;
      if (next && next > now) {
        throw new AppError(HttpStatus.TOO_MANY_REQUESTS, 'CHECK_IN_LIMIT', 'You checked in recently. You can ask again in a few days.');
      }
      const c = await tx.conversation.create({
        data: {
          kind: 'CHECK_IN',
          checkInProposalId: p.id,
          expiresAt: new Date(now.getTime() + CHECK_IN_WINDOW_HOURS * HOUR),
          lastMessageAt: now,
          members: { create: [{ userId: matchmakerId, lastReadAt: now }] },
          messages: { create: [{ senderId: matchmakerId, bodyEncrypted: this.crypto.encrypt(CHECK_IN_MESSAGE), createdAt: now }] },
        },
      });
      // Only two people who were actually introduced are asked, and only while nobody involved has
      // blocked anyone. Otherwise the question quietly closes after 24 hours, which the matchmaker
      // can't tell apart from nobody answering.
      const pair = p.parties.filter((x) => x.userId && x.user?.status === 'ACTIVE').map((x) => x.userId!);
      if (p.status === 'CONFIRMED' && pair.length === 2 && !(await this.anyBlock(tx, [matchmakerId, ...pair]))) {
        await tx.checkInInvite.createMany({ data: pair.map((userId) => ({ conversationId: c.id, userId })) });
        await this.notifications.record(tx, pair, 'CHECK_IN_REQUEST', c.id);
      }
      await this.audit.record({ actorType: 'USER', actorUserId: matchmakerId, action: 'check_in.started', targetType: 'introduction_proposal', targetId: p.id, requestId }, tx);
      return { conversationId: c.id };
    });
  }

  /** "Can I check in?" questions waiting for you. */
  async requests(userId: string): Promise<CheckInRequest[]> {
    const now = new Date();
    const rows = await this.prisma.checkInInvite.findMany({
      where: { userId, status: 'PENDING', conversation: { status: 'OPEN', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } },
      include: {
        conversation: {
          include: {
            messages: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 1, select: { sender: { select: { preferredName: true } } } },
            checkInInvites: { where: { userId: { not: userId } }, select: { user: { select: { preferredName: true } } } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      fromName: firstName(r.conversation.messages[0]?.sender.preferredName),
      withName: firstName(r.conversation.checkInInvites[0]?.user.preferredName),
      // Once one of you joins it stays open; the window is only for the first yes.
      expiresAt: (r.conversation.expiresAt ?? new Date(r.createdAt.getTime() + CHECK_IN_WINDOW_HOURS * HOUR)).toISOString(),
    }));
  }

  /** "Yes": you join the group chat. */
  async accept(userId: string, inviteId: string): Promise<{ conversationId: string }> {
    return this.prisma.$transaction(async (tx) => {
      const invite = await tx.checkInInvite.findFirst({ where: { id: inviteId, userId } });
      if (!invite) throw notFound();
      await lockKey(tx, `conversation:${invite.conversationId}`);
      const c = await tx.conversation.findUniqueOrThrow({ where: { id: invite.conversationId }, include: { members: true } });
      if (invite.status === 'ACCEPTED' && c.members.some((m) => m.userId === userId)) return { conversationId: c.id };
      if (invite.status !== 'PENDING' || c.status !== 'OPEN' || (c.expiresAt && c.expiresAt <= new Date())) throw closed();
      if (await this.anyBlock(tx, [userId, ...c.members.map((m) => m.userId)])) throw closed();
      await tx.checkInInvite.update({ where: { id: invite.id }, data: { status: 'ACCEPTED', answeredAt: new Date() } });
      await tx.conversationMember.create({ data: { conversationId: c.id, userId } });
      // Someone said yes: it stays open.
      await tx.conversation.update({ where: { id: c.id }, data: { expiresAt: null } });
      return { conversationId: c.id };
    });
  }

  /** "Not now". Nobody is told. */
  async decline(userId: string, inviteId: string): Promise<void> {
    const n = await this.prisma.checkInInvite.updateMany({
      where: { id: inviteId, userId, status: 'PENDING' },
      data: { status: 'DECLINED', answeredAt: new Date() },
    });
    if (!n.count && !(await this.prisma.checkInInvite.count({ where: { id: inviteId, userId } }))) throw notFound();
  }

  /** Leave a check-in. When the matchmaker leaves, or nobody else is left, it ends for everyone. */
  async leave(userId: string, conversationId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const c = await tx.conversation.findFirst({
        where: { id: conversationId, kind: 'CHECK_IN', members: { some: { userId } } },
        include: { members: true, messages: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 1, select: { senderId: true } } },
      });
      if (!c) throw notFound();
      const asker = c.messages[0]?.senderId;
      const rest = c.members.filter((m) => m.userId !== userId);
      if (asker === userId || !rest.some((m) => m.userId !== asker)) {
        if (c.status === 'OPEN') await tx.conversation.update({ where: { id: c.id }, data: { status: 'CLOSED', closeReason: 'LEFT', closedAt: new Date() } });
        return;
      }
      await tx.conversationMember.deleteMany({ where: { conversationId: c.id, userId } });
    });
  }

  /** Marks check-ins nobody said yes to as closed (they already read as ended). */
  async sweep(now = new Date()): Promise<number> {
    const r = await this.prisma.conversation.updateMany({
      where: { kind: 'CHECK_IN', status: 'OPEN', expiresAt: { lte: now } },
      data: { status: 'CLOSED', closeReason: 'NO_REPLY', closedAt: now },
    });
    return r.count;
  }

  /** For the matchmaker's list of suggestions: an open check-in, and when they may ask again. */
  async stateFor(matchmakerId: string, proposalIds: string[]): Promise<Map<string, { open: string | null; nextAt: string | null }>> {
    const out = new Map<string, { open: string | null; nextAt: string | null }>();
    if (!proposalIds.length) return out;
    const now = new Date();
    const rows = await this.prisma.conversation.findMany({
      where: { kind: 'CHECK_IN', checkInProposalId: { in: proposalIds } },
      select: { id: true, checkInProposalId: true, status: true, expiresAt: true, createdAt: true, members: { where: { userId: matchmakerId }, select: { id: true } } },
      orderBy: { createdAt: 'desc' },
    });
    for (const id of proposalIds) {
      const mine = rows.filter((r) => r.checkInProposalId === id);
      const open = mine.find((r) => r.status === 'OPEN' && r.members.length && (!r.expiresAt || r.expiresAt > now));
      const next = mine[0] ? new Date(mine[0].createdAt.getTime() + CHECK_IN_COOLDOWN_DAYS * DAY) : null;
      out.set(id, { open: open?.id ?? null, nextAt: !open && next && next > now ? next.toISOString() : null });
    }
    return out;
  }

  private async anyBlock(db: Db, people: string[]): Promise<boolean> {
    const ids = [...new Set(people)];
    return (await db.block.count({ where: { blockerId: { in: ids }, blockedId: { in: ids } } })) > 0;
  }
}
