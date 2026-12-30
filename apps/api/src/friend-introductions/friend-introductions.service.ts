import { HttpStatus, Injectable } from '@nestjs/common';
import type { FriendIntroduction } from '@prisma/client';
import {
  INTRODUCTION_DAYS,
  INTRODUCTIONS_OPEN_MAX,
  type FriendIntroductionState,
  type FriendIntroductionView,
  type IntroduceCandidate,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { HAS_FACE } from '../common/face';
import { ConversationsService } from '../conversations/conversations.service';
import { pair, sameWorld } from '../friends/friends.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';

const DAY = 24 * 60 * 60_000;
/** Answered or ended introductions are deleted this long afterwards; the card then reads "ended". */
const KEEP = 30 * DAY;

const firstName = (n?: string | null) => n?.trim().split(/\s+/)[0] || 'A friend';
const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const refused = () => new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'CANNOT_INTRODUCE', 'You can’t introduce these two right now.');

/**
 * Introduce a Friend (ADR 0080). In a friend chat, A introduces their friend F to B. B says Sure
 * before F is named or asked; then F gets an ordinary friend request from B labelled "Introduced
 * by A". F's no is silent like every request: A and B see "waiting" until 14 days pass, then
 * "ended", the same as no answer. Nothing here tells anyone about a block.
 */
@Injectable()
export class FriendIntroductionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeService,
    private readonly audit: AuditService,
  ) {}

  /** Your friends you could introduce here: not already friends with them, with a photo, in the same world. */
  async candidates(userId: string, conversationId: string): Promise<IntroduceCandidate[]> {
    const { otherId } = await this.friendChat(this.prisma, userId, conversationId);
    const mine = await this.friendIds(this.prisma, userId);
    const theirs = new Set(await this.friendIds(this.prisma, otherId));
    const ids = mine.filter((id) => id !== otherId && !theirs.has(id));
    if (!ids.length) return [];
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids }, status: 'ACTIVE', ...HAS_FACE },
      select: { id: true, preferredName: true, reviewDemo: true },
      orderBy: { preferredName: 'asc' },
    });
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { reviewDemo: true } });
    return users.filter((u) => u.reviewDemo === me.reviewDemo).map((u) => ({ userId: u.id, name: u.preferredName?.trim() || 'A friend' }));
  }

  /** Make the introduction: a card in the chat, nothing to the friend yet. */
  async introduce(userId: string, conversationId: string, friendId: string, requestId?: string): Promise<FriendIntroductionView> {
    const out = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const { c, to } = await this.conversations.sendGuard(tx, userId, conversationId);
      if (c.kind !== 'FRIEND') throw notFound();
      const otherId = c.members.find((m) => m.userId !== userId)?.userId;
      if (!otherId || friendId === userId || friendId === otherId) throw refused();
      if (!(await this.accepted(tx, userId, friendId))) throw notFound();
      const friend = await tx.user.findFirst({ where: { id: friendId, status: 'ACTIVE', ...HAS_FACE }, select: { id: true } });
      if (!friend || !(await sameWorld(tx, otherId, friendId)) || (await this.accepted(tx, otherId, friendId))) throw refused();
      const [a, b] = [otherId, friendId].sort();
      await lockKey(tx, `introduction:${a}:${b}`);
      const waiting = await tx.friendIntroduction.count({
        where: { status: { in: ['ASKED', 'SENT'] }, OR: [{ toId: otherId, friendId }, { toId: friendId, friendId: otherId }] },
      });
      if (waiting) throw new AppError(HttpStatus.CONFLICT, 'INTRODUCTION_WAITING', 'These two already have an introduction waiting.');
      const open = await tx.friendIntroduction.count({ where: { introducerId: userId, status: { in: ['ASKED', 'SENT'] } } });
      if (open >= INTRODUCTIONS_OPEN_MAX) {
        throw new AppError(HttpStatus.TOO_MANY_REQUESTS, 'INTRODUCTION_LIMIT', `You can have up to ${INTRODUCTIONS_OPEN_MAX} introductions waiting.`);
      }
      const intro = await tx.friendIntroduction.create({
        data: { conversationId, introducerId: userId, toId: otherId, friendId, endsAt: new Date(Date.now() + INTRODUCTION_DAYS * DAY) },
      });
      await this.conversations.write(tx, c, userId, to, { kind: 'INTRODUCTION', text: intro.id });
      await this.log(tx, userId, 'friend_introduction.made', intro.id, requestId);
      return { intro, members: c.members.map((m) => m.userId) };
    });
    this.realtime.messageSent(conversationId, out.members);
    return (await this.views(userId, [out.intro]))[0]!;
  }

  /**
   * Sure / No thanks, by the person in the chat. Sure sends the friend an ordinary request from
   * them, labelled with the introducer, unless something stands in the way (a block, the friend
   * left): then nothing is sent and it simply runs out like an unanswered request.
   */
  async respond(userId: string, id: string, sure: boolean, requestId?: string): Promise<FriendIntroductionView> {
    const out = await this.prisma.$transaction(async (tx) => {
      const intro = await tx.friendIntroduction.findFirst({ where: { id, toId: userId } });
      if (!intro) throw notFound();
      await lockKey(tx, `friend-introduction:${id}`);
      const fresh = await tx.friendIntroduction.findUniqueOrThrow({ where: { id } });
      if (fresh.status !== 'ASKED') return fresh;
      const now = new Date();
      if (!sure) {
        const ended = await tx.friendIntroduction.update({ where: { id }, data: { status: 'ENDED', answeredAt: now } });
        await this.log(tx, userId, 'friend_introduction.declined', id, requestId);
        return ended;
      }
      // The 14 days run from the introduction, so its end never hints at what anyone answered.
      const sent = await tx.friendIntroduction.update({ where: { id }, data: { status: 'SENT', answeredAt: now } });
      if (await this.canAsk(tx, intro)) {
        const key = pair(userId, intro.friendId);
        await lockKey(tx, `friendship:${key.lowId}:${key.highId}`);
        const existing = await tx.friendship.findUnique({ where: { lowId_highId: key } });
        if (!existing) {
          const f = await tx.friendship.create({ data: { ...key, askedById: userId, source: 'INTRODUCTION', introducedById: intro.introducerId } });
          await this.notifications.record(tx, [intro.friendId], 'CIRCLE_UPDATE', f.id);
        } else if (existing.status === 'PENDING' && existing.askedById === userId && !existing.introducedById) {
          await tx.friendship.update({ where: { id: existing.id }, data: { introducedById: intro.introducerId } });
        }
      }
      await this.log(tx, userId, 'friend_introduction.accepted', id, requestId);
      return sent;
    });
    this.realtime.messagesChanged(out.conversationId, [out.introducerId, out.toId]);
    return (await this.views(userId, [out]))[0]!;
  }

  /** The introductions behind the cards in one of your friend chats. */
  async forConversation(userId: string, conversationId: string): Promise<FriendIntroductionView[]> {
    await this.friendChat(this.prisma, userId, conversationId, true);
    const rows = await this.prisma.friendIntroduction.findMany({ where: { conversationId, OR: [{ introducerId: userId }, { toId: userId }] }, orderBy: { createdAt: 'asc' } });
    return this.views(userId, rows);
  }

  /**
   * Every minute with the outbox: a SENT introduction whose friends made friends becomes ACCEPTED;
   * one past its 14 days ends and its request, if still waiting, is withdrawn; old ones go.
   */
  async sweep(now = new Date()): Promise<{ ended: number; deleted: number }> {
    const sent = await this.prisma.friendIntroduction.findMany({ where: { status: 'SENT' }, take: 500 });
    let ended = 0;
    for (const i of sent) {
      if (await this.accepted(this.prisma, i.toId, i.friendId)) {
        await this.prisma.friendIntroduction.updateMany({ where: { id: i.id, status: 'SENT' }, data: { status: 'ACCEPTED' } });
      } else if (i.endsAt <= now) {
        await this.prisma.$transaction(async (tx) => {
          await tx.friendship.deleteMany({ where: { ...pair(i.toId, i.friendId), status: 'PENDING', source: 'INTRODUCTION' } });
          await tx.friendIntroduction.updateMany({ where: { id: i.id, status: 'SENT' }, data: { status: 'ENDED' } });
        });
        ended++;
      }
    }
    const stale = await this.prisma.friendIntroduction.updateMany({ where: { status: 'ASKED', endsAt: { lte: now } }, data: { status: 'ENDED' } });
    const old = await this.prisma.friendIntroduction.deleteMany({
      where: { status: { in: ['ACCEPTED', 'ENDED'] }, endsAt: { lte: new Date(now.getTime() - KEEP) } },
    });
    return { ended: ended + stale.count, deleted: old.count };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private async views(userId: string, rows: FriendIntroduction[]): Promise<FriendIntroductionView[]> {
    if (!rows.length) return [];
    const ids = [...new Set(rows.flatMap((r) => [r.introducerId, r.toId, r.friendId]))];
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, preferredName: true } });
    const name = new Map(users.map((u) => [u.id, u.preferredName?.trim() || 'A friend']));
    const out: FriendIntroductionView[] = [];
    for (const r of rows) {
      const mine = r.introducerId === userId;
      const over = r.endsAt <= new Date();
      let state: FriendIntroductionState = r.status === 'ACCEPTED' ? 'FRIENDS' : r.status;
      if (state === 'SENT' && (await this.accepted(this.prisma, r.toId, r.friendId))) state = 'FRIENDS';
      if ((state === 'SENT' || state === 'ASKED') && over) state = 'ENDED';
      // The introducer sees "waiting" until it's friends or the 14 days are up: never a no.
      if (mine && state !== 'FRIENDS') state = over ? 'ENDED' : 'SENT';
      const showFriend = mine || state === 'FRIENDS';
      out.push({
        id: r.id,
        mine,
        state,
        canAnswer: !mine && state === 'ASKED',
        friend: showFriend ? { userId: r.friendId, name: name.get(r.friendId) ?? 'A friend' } : null,
        introducer: firstName(name.get(r.introducerId)),
        to: firstName(name.get(r.toId)),
      });
    }
    return out;
  }

  /** You're in this friend chat; returns the other person. */
  private async friendChat(db: Db, userId: string, conversationId: string, anyState = false): Promise<{ otherId: string }> {
    const c = await db.conversation.findFirst({
      where: { id: conversationId, kind: 'FRIEND', ...(anyState ? {} : { status: 'OPEN' }), members: { some: { userId } } },
      include: { members: { select: { userId: true } } },
    });
    const otherId = c?.members.find((m) => m.userId !== userId)?.userId;
    if (!c || !otherId) throw notFound();
    return { otherId };
  }

  /** Still OK to ask: the introducer is friends with both, nobody blocked anybody, everyone's here. */
  private async canAsk(db: Db, i: FriendIntroduction): Promise<boolean> {
    const people = [i.introducerId, i.toId, i.friendId];
    const active = await db.user.count({ where: { id: { in: people }, status: 'ACTIVE' } });
    if (active !== 3) return false;
    if (!(await this.accepted(db, i.introducerId, i.toId)) || !(await this.accepted(db, i.introducerId, i.friendId))) return false;
    const blocks = await db.block.count({
      where: { OR: [{ blockerId: i.toId, blockedId: i.friendId }, { blockerId: i.friendId, blockedId: i.toId }] },
    });
    return blocks === 0;
  }

  private async accepted(db: Db, a: string, b: string): Promise<boolean> {
    return (await db.friendship.count({ where: { ...pair(a, b), status: 'ACCEPTED' } })) > 0;
  }

  private async friendIds(db: Db, userId: string): Promise<string[]> {
    const rows = await db.friendship.findMany({ where: { status: 'ACCEPTED', OR: [{ lowId: userId }, { highId: userId }] }, select: { lowId: true, highId: true } });
    return rows.map((f) => (f.lowId === userId ? f.highId : f.lowId));
  }

  private log(tx: Db, userId: string, action: string, targetId: string, requestId?: string) {
    return this.audit.record({ actorType: 'USER', actorUserId: userId, action, targetType: 'friend_introduction', targetId, requestId }, tx);
  }
}
