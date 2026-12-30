import { randomInt } from 'node:crypto';
import { HAS_FACE } from '../common/face';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { FriendCodeView, FriendRequestView, FriendSettings } from '@alarina/shared';
import { ConsentService } from '../consent/consent.service';
import { ConversationsService } from '../conversations/conversations.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService, type Db } from '../prisma/prisma.service';

/** No 0/O, 1/I/L: easy to read out loud or type from a message. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 8;
const MAX_OPEN_REQUESTS = 30;
const FALLBACK_NAME = 'A friend';

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");

/** Each pair is stored once, lower id first. */
export function pair(a: string, b: string): { lowId: string; highId: string } {
  return a < b ? { lowId: a, highId: b } : { lowId: b, highId: a };
}

/**
 * Makes two people friends, inside the caller's transaction. Used where someone has already
 * said yes to a friend's invitation (a link they opened, a circle invite they accepted), so no
 * second request is needed. Every circle member is a friend of its coordinator (ADR 0056).
 */
export async function befriend(tx: Db, askedById: string, otherId: string, now = new Date()): Promise<void> {
  if (askedById === otherId || !(await sameWorld(tx, askedById, otherId))) return;
  const key = pair(askedById, otherId);
  await tx.friendship.upsert({
    where: { lowId_highId: key },
    create: { ...key, askedById, source: 'INVITE', status: 'ACCEPTED', acceptedAt: now },
    update: { status: 'ACCEPTED', acceptedAt: now },
  });
}

/**
 * Both real members, or both in the App Store review world (docs/app-store-submission.md): a
 * friendship never crosses between them.
 */
export async function sameWorld(db: Db, a: string, b: string): Promise<boolean> {
  const demo = await db.user.count({ where: { id: { in: [a, b] }, reviewDemo: true } });
  return demo === 0 || demo === 2;
}

/** Accepts "ab3k-9xq2", "AB3K 9XQ2" and so on. */
export function normaliseCode(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

/**
 * Friends (ADR 0032): two people who both agreed they know each other. You become friends by
 * inviting someone who then joins and lets you know, or by one person entering the other's
 * private friend code and the other accepting. There is no search: a code is only ever shared
 * on purpose. Declining or removing is silent.
 */
@Injectable()
export class FriendsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly consent: ConsentService,
    private readonly conversations: ConversationsService,
  ) {}

  async settings(userId: string): Promise<FriendSettings> {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { shareWithFriends: true } });
    return { shareWithFriends: u.shareWithFriends };
  }

  /**
   * "Friends can see my photos and basics": name, age, area, bio, interests and photos. Never
   * what you're looking for. Needs a finished profile; turning it on records photo consent.
   */
  async updateSettings(userId: string, shareWithFriends: boolean, requestId?: string): Promise<FriendSettings> {
    await this.prisma.$transaction(async (tx) => {
      if (shareWithFriends) {
        const profile = await tx.participantProfile.findUnique({ where: { userId }, select: { status: true, _count: { select: { photos: true } } } });
        if (profile?.status !== 'ACTIVE') throw new AppError(HttpStatus.CONFLICT, 'PROFILE_INCOMPLETE', 'Finish your profile first.');
        if (profile._count.photos) {
          await tx.disclosurePermission.upsert({
            where: { userId_field: { userId, field: 'PHOTO' } },
            create: { userId, field: 'PHOTO', level: 'AFTER_MUTUAL' },
            update: { level: 'AFTER_MUTUAL' },
          });
          await this.consent.grant(tx, userId, 'PROFILE_PHOTO_DISCLOSURE', 'WEB_SETTINGS', requestId);
        }
      }
      await tx.user.update({ where: { id: userId }, data: { shareWithFriends } });
      await this.log(tx, userId, shareWithFriends ? 'friend.share_on' : 'friend.share_off', null, requestId);
    });
    return this.settings(userId);
  }

  async code(userId: string): Promise<FriendCodeView> {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { friendCode: true } });
    if (me.friendCode) return { code: me.friendCode };
    for (let i = 0; i < 5; i++) {
      const code = Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
      const { count } = await this.prisma.user
        .updateMany({ where: { id: userId, friendCode: null }, data: { friendCode: code } })
        .catch(() => ({ count: -1 })); // a clash with someone else's code: try another
      if (count === 1) return { code };
      if (count === 0) {
        const again = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { friendCode: true } });
        if (again.friendCode) return { code: again.friendCode };
      }
    }
    throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'TRY_AGAIN', 'Please try again.');
  }

  /** Make a new code; the old one stops working. */
  async resetCode(userId: string): Promise<FriendCodeView> {
    await this.prisma.user.update({ where: { id: userId }, data: { friendCode: null } });
    return this.code(userId);
  }

  /**
   * Ask to be friends with whoever owns `code`. If they already asked you, you're friends now.
   * Blocked pairs and your own code read like a code that doesn't exist.
   */
  async request(userId: string, raw: string, requestId?: string): Promise<{ status: 'SENT' | 'FRIENDS' }> {
    const code = normaliseCode(raw);
    const bad = () => new AppError(HttpStatus.NOT_FOUND, 'FRIEND_CODE', "That code didn't work. Check it with your friend.");
    if (code.length !== CODE_LENGTH) throw bad();
    return this.prisma.$transaction(async (tx) => {
      const other = await tx.user.findUnique({ where: { friendCode: code }, select: { id: true, status: true } });
      if (!other || other.id === userId || other.status !== 'ACTIVE' || (await this.blocked(tx, userId, other.id)) || !(await sameWorld(tx, userId, other.id))) throw bad();
      const key = pair(userId, other.id);
      await lockKey(tx, `friendship:${key.lowId}:${key.highId}`);
      const existing = await tx.friendship.findUnique({ where: { lowId_highId: key } });
      if (existing?.status === 'ACCEPTED') return { status: 'FRIENDS' as const };
      if (existing && existing.askedById !== userId) {
        await tx.friendship.update({ where: { id: existing.id }, data: { status: 'ACCEPTED', acceptedAt: new Date() } });
        await this.log(tx, userId, 'friend.accepted', existing.id, requestId);
        return { status: 'FRIENDS' as const };
      }
      if (existing) return { status: 'SENT' as const };
      const open = await tx.friendship.count({ where: { askedById: userId, status: 'PENDING' } });
      if (open >= MAX_OPEN_REQUESTS) {
        throw new AppError(HttpStatus.CONFLICT, 'TOO_MANY_REQUESTS', 'Wait for some of your requests to be answered first.');
      }
      const f = await tx.friendship.create({ data: { ...key, askedById: userId, source: 'REQUEST' } });
      await this.notifications.record(tx, [other.id], 'CIRCLE_UPDATE', f.id);
      await this.log(tx, userId, 'friend.requested', f.id, requestId);
      return { status: 'SENT' as const };
    });
  }

  /** Requests waiting for you. */
  async incoming(userId: string): Promise<FriendRequestView[]> {
    const rows = await this.prisma.friendship.findMany({
      where: { status: 'PENDING', askedById: { not: userId }, OR: [{ lowId: userId }, { highId: userId }], asker: { status: 'ACTIVE', ...HAS_FACE } },
      include: { asker: { select: { id: true, preferredName: true, createdAt: true } }, introducer: { select: { preferredName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    if (!rows.length) return [];
    // Friends you both have: a quick way to tell two people with the same name apart.
    const accepted = await this.prisma.friendship.findMany({
      where: { status: 'ACCEPTED', OR: [userId, ...rows.map((f) => f.asker.id)].flatMap((id) => [{ lowId: id }, { highId: id }]) },
      select: { lowId: true, highId: true },
    });
    const friendsOf = new Map<string, Set<string>>();
    for (const f of accepted) {
      for (const [a, b] of [[f.lowId, f.highId], [f.highId, f.lowId]] as const) {
        if (!friendsOf.has(a)) friendsOf.set(a, new Set());
        friendsOf.get(a)!.add(b);
      }
    }
    const mine = friendsOf.get(userId) ?? new Set<string>();
    return rows.map((f) => ({
      id: f.id,
      userId: f.asker.id,
      name: f.asker.preferredName ?? FALLBACK_NAME,
      createdAt: f.createdAt.toISOString(),
      photo: true,
      mutualFriends: [...(friendsOf.get(f.asker.id) ?? [])].filter((id) => mine.has(id)).length,
      memberSince: new Date(Date.UTC(f.asker.createdAt.getUTCFullYear(), f.asker.createdAt.getUTCMonth(), 1)).toISOString().slice(0, 10),
      introducedBy: f.introducer ? f.introducer.preferredName?.trim().split(/\s+/)[0] || 'A friend' : null,
    }));
  }

  async respond(userId: string, id: string, accept: boolean, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const f = await tx.friendship.findFirst({
        where: { id, status: 'PENDING', askedById: { not: userId }, OR: [{ lowId: userId }, { highId: userId }] },
      });
      if (!f) throw notFound();
      if (accept) {
        await tx.friendship.update({ where: { id }, data: { status: 'ACCEPTED', acceptedAt: new Date() } });
      } else {
        // Silent: the asker sees nothing at all, the same as "not answered yet".
        await tx.friendship.delete({ where: { id } });
      }
      await this.log(tx, userId, accept ? 'friend.accepted' : 'friend.declined', id, requestId);
    });
  }

  /** Stop being friends. Circles you're both in are unaffected. Nobody is told. */
  async remove(userId: string, friendId: string, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.friendship.deleteMany({ where: pair(userId, friendId) });
      if (!count) throw notFound();
      await this.conversations.endFriendChat(tx, userId, friendId);
      await this.log(tx, userId, 'friend.removed', null, requestId);
    });
  }

  /**
   * Someone joined from an invitation and chose to let the inviter know: they're friends.
   * Called inside the sign-in transaction.
   */
  async fromInvitation(tx: Db, inviterId: string, newcomerId: string): Promise<void> {
    if (inviterId === newcomerId || !(await sameWorld(tx, inviterId, newcomerId))) return;
    const key = pair(inviterId, newcomerId);
    await tx.friendship.upsert({
      where: { lowId_highId: key },
      create: { ...key, askedById: inviterId, source: 'INVITE', status: 'ACCEPTED', acceptedAt: new Date() },
      update: { status: 'ACCEPTED', acceptedAt: new Date() },
    });
  }

  private async blocked(db: Db, a: string, b: string): Promise<boolean> {
    const n = await db.block.count({
      where: {
        OR: [
          { blockerId: a, blockedId: b },
          { blockerId: b, blockedId: a },
        ],
      },
    });
    return n > 0;
  }

  private log(tx: Db, userId: string, action: string, targetId: string | null, requestId?: string) {
    return this.audit.record(
      { actorType: 'USER', actorUserId: userId, action, targetType: 'friendship', targetId: targetId ?? undefined, requestId },
      tx,
    );
  }
}
