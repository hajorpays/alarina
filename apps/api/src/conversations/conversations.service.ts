import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Conversation, ConversationCloseReason, MessageKind, Prisma } from '@prisma/client';
import {
  CONVERSATION_STATE_MESSAGES,
  DELETE_FOR_EVERYONE_HOURS,
  DISAPPEAR_AFTER_VIEWING,
  EDIT_MESSAGE_MINUTES,
  MAX_MESSAGE_LENGTH,
  REPLAY_WINDOW_SECONDS,
  STREAK_SHOWS_AT,
  pairKey,
  type CheckInState,
  type ConversationState,
  type ConversationSummary,
  type ConversationView,
  type MessageView,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { ConsentService } from '../consent/consent.service';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { NotificationsService } from '../notifications/notifications.service';

const PAGE = 50;
const FALLBACK_FIRST = 'Someone';
const firstName = (n?: string | null) => (n?.trim().split(/\s+/)[0] || FALLBACK_FIRST);

/** A conversation with its people, and for a check-in, the match it's about (ADR 0043). */
const WITH_PEOPLE = {
  members: { include: { user: { select: { preferredName: true, status: true } } } },
  checkInProposal: { select: { parties: { select: { userId: true, user: { select: { preferredName: true } } } } } },
} as const;
type WithPeople = Prisma.ConversationGetPayload<{ include: typeof WITH_PEOPLE }>;
const DAY = 86_400_000;

/** What a message view needs: media (never the bytes), the viewer's star, reactions, opens, the reply. */
export const MESSAGE_PARTS = (userId: string) =>
  ({
    media: { select: { mime: true, width: true, height: true, durationMs: true, purgedAt: true, sensitive: true } },
    opens: { select: { userId: true, openedAt: true, closedAt: true, replayedAt: true } },
    stars: { where: { userId }, select: { userId: true } },
    reactions: { select: { userId: true, emoji: true } },
    replyTo: { select: { id: true, senderId: true, kind: true, bodyEncrypted: true, deletedAt: true, expiresAt: true } },
  }) satisfies Prisma.MessageInclude;
export type MessageWithParts = Prisma.MessageGetPayload<{ include: ReturnType<typeof MESSAGE_PARTS> }>;

/** Kinds a person sends (as opposed to chat events), and so can delete. */
export const SENDABLE: MessageKind[] = ['TEXT', 'PHOTO', 'VIDEO', 'VOICE', 'STICKER'];
/**
 * Chats where photos and videos wait for both people's yes (keeps unsolicited photos out). Friend
 * chats and check-ins are between people who already know each other.
 */
export const PHOTOS_BY_AGREEMENT: Conversation['kind'][] = ['MATCH', 'CIRCLE'];
/** Lagos is UTC+1 all year: the day a message counts towards for a streak. */
export const lagosDay = (d: Date) => new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10);
/** "Until I turn it back on": a mute that never runs out. */
export const MUTED_FOREVER = new Date('9999-12-31T00:00:00Z');
/** At most this many media items are copied into one report. */
const MEDIA_EVIDENCE = 10;

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");

/** Hidden for both people: a block, or a safety action against one of them (ADR 0010). */
const HIDDEN: ConversationCloseReason[] = ['BLOCKED', 'SAFETY_ACTION'];

export function conversationState(
  c: Pick<Conversation, 'status' | 'closeReason'> & { expiresAt?: Date | null },
  now = new Date(),
): ConversationState {
  // A check-in nobody said yes to has ended, even before the sweep marks it closed (ADR 0043).
  if (c.status === 'OPEN') return c.expiresAt && c.expiresAt <= now ? 'ENDED' : 'OPEN';
  return c.closeReason && HIDDEN.includes(c.closeReason) ? 'UNAVAILABLE' : 'ENDED';
}

/** Invisible or direction-changing characters that could disguise a message. */
const INVISIBLE = new Set([
  0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067,
  0x2068, 0x2069, 0xfeff,
]);

/** Strips control and invisible characters (keeping new lines and tabs), normalises line endings and trims. */
export function cleanMessage(text: string): string {
  const kept = [...text.replace(/\r\n?/g, '\n')].filter((ch) => {
    const c = ch.codePointAt(0)!;
    if (c === 0x0a || c === 0x09) return true;
    if (c < 0x20 || c === 0x7f) return false;
    return !INVISIBLE.has(c);
  });
  return kept
    .join('')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

/**
 * Private messaging after mutual approval (CLAUDE.md §6.11, ADR 0010). Access is by conversation
 * membership only — created for the two introduced people and nobody else — so no matchmaker,
 * facilitator, trusted-circle member or administrator path leads here. Text only.
 */
@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly consent: ConsentService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ─── Lifecycle (called from introductions, safety and privacy) ────────────

  /** Opens the conversation for a just-confirmed introduction. Idempotent. */
  async openFor(tx: Db, proposalId: string, userIds: [string, string]) {
    const existing = await tx.conversation.findUnique({ where: { proposalId } });
    if (existing) return existing;
    return tx.conversation.create({
      data: { proposalId, members: { create: userIds.map((userId) => ({ userId })) } },
    });
  }

  async closeForProposal(tx: Db, proposalId: string, reason: ConversationCloseReason) {
    await tx.conversation.updateMany({
      where: { proposalId, status: 'OPEN' },
      data: { status: 'CLOSED', closeReason: reason, closedAt: new Date() },
    });
    // A block between the two also ends any check-in on them: they must never share a chat.
    // Only then: closing it when they simply ended things would tell the matchmaker so.
    if (HIDDEN.includes(reason)) {
      await tx.conversation.updateMany({
        where: { checkInProposalId: proposalId, status: 'OPEN' },
        data: { status: 'CLOSED', closeReason: reason, closedAt: new Date() },
      });
    }
  }

  // ─── Friends (ADR 0036) ───────────────────────────────────────────────────

  /**
   * Your chat with a friend, opened the first time either of you taps "Message". Only while you're
   * accepted friends, both active, and neither has blocked the other. Anyone else gets a 404, so
   * this never says whether two people are friends.
   */
  async withFriend(userId: string, friendId: string): Promise<{ conversationId: string }> {
    if (friendId === userId) throw notFound();
    const key = pairKey(userId, friendId);
    const id = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `friend-chat:${key}`);
      const [lowId, highId] = key.split(':') as [string, string];
      const friends = await tx.friendship.findFirst({
        where: { lowId, highId, status: 'ACCEPTED', low: { status: 'ACTIVE' }, high: { status: 'ACTIVE' } },
        select: { id: true },
      });
      const blocked = await tx.block.count({
        where: { OR: [{ blockerId: userId, blockedId: friendId }, { blockerId: friendId, blockedId: userId }] },
      });
      if (!friends || blocked) throw notFound();
      const existing = await tx.conversation.findUnique({ where: { friendKey: key } });
      if (existing) {
        if (existing.status === 'CLOSED' && existing.closeReason && HIDDEN.includes(existing.closeReason)) throw notFound();
        // Friends again after removing each other: the same chat picks up where it left off.
        if (existing.status === 'CLOSED') {
          await tx.conversation.update({ where: { id: existing.id }, data: { status: 'OPEN', closeReason: null, closedAt: null } });
        }
        return existing.id;
      }
      const created = await tx.conversation.create({
        data: { kind: 'FRIEND', friendKey: key, disappearSeconds: DISAPPEAR_AFTER_VIEWING, members: { create: [{ userId }, { userId: friendId }] } },
      });
      return created.id;
    });
    return { conversationId: id };
  }

  // ─── Circle chats (ADR 0053) ──────────────────────────────────────────────

  /**
   * The chat between two members of a circle, opened the first time either taps "Message". The
   * caller (CirclesService) has already checked that both are shown in `circleId`, that neither has
   * blocked the other and that no hidden rule keeps them apart. One chat per pair, whatever the
   * circle; an ended one picks up again, a blocked one never does.
   */
  async openCircleChat(tx: Db, circleId: string, userId: string, otherId: string): Promise<string> {
    // Nobody can message a profile shown before its owner joined the app (ADR 0055).
    if (await tx.user.count({ where: { id: { in: [userId, otherId] }, hostedAt: { not: null } } })) throw notFound();
    const key = pairKey(userId, otherId);
    await lockKey(tx, `circle-chat:${key}`);
    const existing = await tx.conversation.findUnique({ where: { circleKey: key } });
    if (existing) {
      if (existing.status === 'CLOSED' && existing.closeReason && HIDDEN.includes(existing.closeReason)) throw notFound();
      if (existing.status === 'CLOSED' || existing.circleId !== circleId) {
        await tx.conversation.update({ where: { id: existing.id }, data: { status: 'OPEN', closeReason: null, closedAt: null, circleId } });
      }
      return existing.id;
    }
    const created = await tx.conversation.create({
      data: { kind: 'CIRCLE', circleKey: key, circleId, members: { create: [{ userId }, { userId: otherId }] } },
    });
    return created.id;
  }

  /** Whether two people are both shown in this circle right now (a circle chat stays open only while they are). */
  async bothShown(db: Db, circleId: string | null, a: string, b: string): Promise<boolean> {
    if (!circleId) return false;
    const n = await db.circleMember.count({
      where: { circleId, userId: { in: [a, b] }, status: 'ACTIVE', showInCircle: true, circle: { membersBrowse: true } },
    });
    return n === 2;
  }

  /**
   * Someone left a circle, was removed or stopped being shown: each of their chats that started there
   * moves to another circle the pair still share, or ends (it reopens if they share one again).
   */
  async settleCircleChats(tx: Db, circleId: string, userId: string) {
    const chats = await tx.conversation.findMany({
      where: { kind: 'CIRCLE', circleId, status: 'OPEN', members: { some: { userId } } },
      include: { members: { select: { userId: true } } },
    });
    for (const c of chats) {
      const other = c.members.find((m) => m.userId !== userId)?.userId;
      const shared = other
        ? await tx.circleMember.findFirst({
            where: {
              userId,
              status: 'ACTIVE',
              showInCircle: true,
              circle: { membersBrowse: true, members: { some: { userId: other, status: 'ACTIVE', showInCircle: true } } },
            },
            select: { circleId: true },
          })
        : null;
      await tx.conversation.update({
        where: { id: c.id },
        data: shared ? { circleId: shared.circleId } : { status: 'CLOSED', closeReason: 'ENDED', closedAt: new Date() },
      });
    }
  }

  /**
   * Block someone you know through MyAlárinà (ADR 0053): a friend, a fellow member, or someone you
   * chat with. No longer friends; every chat the two of you share (including check-ins about you)
   * is hidden for both, never to reopen. Introductions are closed by IntroductionsService.
   */
  async blockPerson(tx: Db, userId: string, otherId: string) {
    await tx.block.upsert({
      where: { blockerId_blockedId: { blockerId: userId, blockedId: otherId } },
      update: {},
      create: { blockerId: userId, blockedId: otherId },
    });
    const [lowId, highId] = pairKey(userId, otherId).split(':') as [string, string];
    await tx.friendship.deleteMany({ where: { lowId, highId } });
    const now = new Date();
    await tx.conversation.updateMany({
      where: { kind: { in: ['FRIEND', 'CIRCLE', 'MATCH'] }, AND: [{ members: { some: { userId } } }, { members: { some: { userId: otherId } } }] },
      data: { status: 'CLOSED', closeReason: 'BLOCKED', closedAt: now },
    });
    await tx.conversation.updateMany({
      where: { kind: 'CHECK_IN', status: 'OPEN', checkInProposal: { pairKey: pairKey(userId, otherId) } },
      data: { status: 'CLOSED', closeReason: 'BLOCKED', closedAt: now },
    });
  }

  /** Stopping being friends ends your chat (it reopens if you become friends again). */
  async endFriendChat(tx: Db, a: string, b: string) {
    await tx.conversation.updateMany({
      where: { friendKey: pairKey(a, b), status: 'OPEN' },
      data: { status: 'CLOSED', closeReason: 'ENDED', closedAt: new Date() },
    });
  }

  /** Block a friend from your chat: no longer friends, the chat is hidden for both, never again. */
  async blockFriend(userId: string, conversationId: string, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const { c, other } = await this.membership(tx, userId, conversationId);
      if (c.kind !== 'FRIEND' && c.kind !== 'CIRCLE') throw notFound();
      await this.blockPerson(tx, userId, other.userId);
      await this.audit.record(
        { actorType: 'USER', actorUserId: userId, action: 'block.created', targetType: 'conversation', targetId: c.id, requestId },
        tx,
      );
    });
  }

  /** Every open conversation a person is in (suspension, account deletion). */
  async closeForUser(tx: Db, userId: string, reason: ConversationCloseReason) {
    await tx.conversation.updateMany({
      where: { status: 'OPEN', members: { some: { userId } } },
      data: { status: 'CLOSED', closeReason: reason, closedAt: new Date() },
    });
  }

  // ─── Reading ──────────────────────────────────────────────────────────────

  async membership(db: Db, userId: string, id: string) {
    const c = await db.conversation.findFirst({
      where: { id, members: { some: { userId } } },
      include: WITH_PEOPLE,
    });
    if (!c) throw notFound();
    const me = c.members.find((m) => m.userId === userId)!;
    // In a check-in nobody has joined yet, there's nobody else (ADR 0043).
    const other = c.members.find((m) => m.userId !== userId)!;
    return { c, me, other };
  }

  /** The matchmaker who asked: the check-in's first message is always theirs (ADR 0043). */
  private async asker(db: Db, conversationId: string): Promise<string | null> {
    const m = await db.message.findFirst({
      where: { conversationId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { senderId: true },
    });
    return m?.senderId ?? null;
  }

  /** First names for a check-in: the matchmaker, the two matched people, whoever's in it. */
  checkInNames(c: WithPeople): Map<string, string> {
    const names = new Map<string, string>();
    for (const p of c.checkInProposal?.parties ?? []) if (p.userId) names.set(p.userId, firstName(p.user?.preferredName));
    for (const m of c.members) if (m.user.status !== 'DELETED') names.set(m.userId, firstName(m.user.preferredName));
    return names;
  }

  private async checkInSummary(c: WithPeople, userId: string, unread: number): Promise<ConversationSummary> {
    const asker = await this.asker(this.prisma, c.id);
    const names = this.checkInNames(c);
    const mine = asker === userId;
    const state = conversationState(c);
    const checkIn: CheckInState = {
      mine,
      waiting: state === 'OPEN' && !!c.expiresAt,
      expiresAt: state === 'OPEN' ? (c.expiresAt?.toISOString() ?? null) : null,
      people: c.members.filter((m) => m.userId !== userId).map((m) => names.get(m.userId) ?? FALLBACK_FIRST),
    };
    const pair = (c.checkInProposal?.parties ?? []).map((p) => (p.userId ? (names.get(p.userId) ?? FALLBACK_FIRST) : FALLBACK_FIRST)).sort();
    return {
      id: c.id,
      kind: 'CHECK_IN',
      introductionId: null,
      friendId: null,
      memberId: null,
      circleId: null,
      // The matchmaker sees the pair; each of the pair sees who asked.
      name: state === 'UNAVAILABLE' ? null : mine ? pair.join(' & ') : (asker ? (names.get(asker) ?? FALLBACK_FIRST) : FALLBACK_FIRST),
      state,
      stateMessage:
        state === 'OPEN'
          ? null
          : state === 'UNAVAILABLE'
            ? CONVERSATION_STATE_MESSAGES.UNAVAILABLE
            : c.status === 'OPEN' || c.closeReason === 'NO_REPLY'
              ? 'This check-in has closed. You can ask again anytime.'
              : 'This check-in has ended.',
      unread,
      lastMessageAt: state === 'UNAVAILABLE' ? null : (c.lastMessageAt?.toISOString() ?? null),
      lastMessage: null,
      checkIn,
      archived: false,
      favourite: false,
      disappearSeconds: c.disappearSeconds ?? 0,
      mutedUntil: null,
      streak: 0,
      streakEnding: false,
    };
  }

  /**
   * Your mute, and the chat's streak (ADR 0057): days in a row everyone here has written, shown
   * from STREAK_SHOWS_AT while it's alive (today or yesterday); "ending" when today isn't done yet.
   */
  extras(c: Pick<Conversation, 'kind' | 'streakCount' | 'streakDay'>, me: { mutedUntil: Date | null }, now = new Date()) {
    const day = c.streakDay?.toISOString().slice(0, 10) ?? null;
    const today = lagosDay(now);
    const yesterday = lagosDay(new Date(now.getTime() - DAY));
    const alive = c.kind !== 'CHECK_IN' && (day === today || day === yesterday) && c.streakCount >= STREAK_SHOWS_AT;
    return {
      mutedUntil: me.mutedUntil && me.mutedUntil > now ? me.mutedUntil.toISOString() : null,
      streak: alive ? c.streakCount : 0,
      streakEnding: alive && day === yesterday,
    };
  }

  /**
   * What one member can see of a conversation's messages (ADR 0052): not hidden by them ("delete
   * for me"), not from before they cleared the chat, and not past a disappearing timer.
   */
  visibleTo(userId: string, conversationId: string, clearedAt: Date | null, now = new Date()): Prisma.MessageWhereInput {
    return {
      conversationId,
      ...(clearedAt ? { createdAt: { gt: clearedAt } } : {}),
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      hides: { none: { userId } },
    };
  }

  async list(userId: string): Promise<ConversationSummary[]> {
    const rows = await this.prisma.conversation.findMany({
      where: { members: { some: { userId } } },
      include: WITH_PEOPLE,
      orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
    });
    const out: ConversationSummary[] = [];
    for (const c of rows) {
      const me = c.members.find((m) => m.userId === userId)!;
      // "Delete chat": gone from your list until someone writes again.
      if (me.clearedAt && (!c.lastMessageAt || c.lastMessageAt <= me.clearedAt)) continue;
      const other = c.members.find((m) => m.userId !== userId)!;
      const state = conversationState(c);
      const visible = this.visibleTo(userId, c.id, me.clearedAt);
      const unread =
        state === 'UNAVAILABLE'
          ? 0
          : await this.prisma.message.count({
              where: {
                ...visible,
                senderId: { not: userId },
                ...(me.lastReadAt && (!me.clearedAt || me.lastReadAt > me.clearedAt) ? { createdAt: { gt: me.lastReadAt } } : {}),
              },
            });
      const last =
        state === 'UNAVAILABLE' ? null : await this.prisma.message.findFirst({ where: visible, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
      const group = c.kind === 'CHECK_IN';
      const names = group ? this.checkInNames(c) : null;
      out.push({
        ...(group ? await this.checkInSummary(c, userId, unread) : this.summary(c, other, state, unread)),
        archived: me.archived,
        favourite: me.favourite,
        disappearSeconds: c.disappearSeconds ?? 0,
        ...this.extras(c, me),
        lastMessage: last
          ? {
              text: last.deletedAt || last.kind !== 'TEXT' ? (last.kind === 'TIMER' || last.kind === 'STICKER' ? this.crypto.decrypt(last.bodyEncrypted) : '') : this.crypto.decrypt(last.bodyEncrypted),
              kind: last.kind,
              deleted: !!last.deletedAt,
              mine: last.senderId === userId,
              senderName: names && last.senderId !== userId ? (names.get(last.senderId) ?? FALLBACK_FIRST) : null,
              read: !group && last.senderId === userId && !!other.lastReadAt && other.lastReadAt >= last.createdAt,
            }
          : null,
      });
    }
    return out;
  }

  private summary(
    c: Conversation,
    other: { userId: string; user: { preferredName: string | null; status: string } },
    state: ConversationState,
    unread: number,
  ): ConversationSummary {
    const friend = c.kind === 'FRIEND';
    const circle = c.kind === 'CIRCLE';
    return {
      id: c.id,
      kind: c.kind,
      introductionId: friend || circle ? null : c.proposalId,
      friendId: friend && state !== 'UNAVAILABLE' ? other.userId : null,
      memberId: circle && state !== 'UNAVAILABLE' ? other.userId : null,
      circleId: circle && state !== 'UNAVAILABLE' ? c.circleId : null,
      name: state === 'UNAVAILABLE' || other.user.status === 'DELETED' ? null : other.user.preferredName,
      state,
      stateMessage: state === 'OPEN' ? null : CONVERSATION_STATE_MESSAGES[state],
      unread,
      lastMessageAt: state === 'UNAVAILABLE' ? null : (c.lastMessageAt?.toISOString() ?? null),
      lastMessage: null,
      checkIn: null,
      archived: false,
      favourite: false,
      disappearSeconds: c.disappearSeconds ?? 0,
      mutedUntil: null,
      streak: 0,
      streakEnding: false,
    };
  }

  /** A page of messages (newest last). Opening the latest page marks it read. */
  async view(userId: string, id: string, before?: string): Promise<ConversationView> {
    const { c, me, other } = await this.membership(this.prisma, userId, id);
    const state = conversationState(c);
    const consented = await this.consent.isActive(this.prisma, userId, 'MESSAGING');
    const needsVerification = await this.needsVerification(this.prisma, userId, c.kind);
    const group = c.kind === 'CHECK_IN';
    const base = {
      ...(group ? await this.checkInSummary(c, userId, 0) : this.summary(c, other, state, 0)),
      archived: me.archived,
      favourite: me.favourite,
      disappearSeconds: c.disappearSeconds ?? 0,
      ...this.extras(c, me),
    };
    const names = group ? this.checkInNames(c) : null;
    const photos = { required: PHOTOS_BY_AGREEMENT.includes(c.kind), mine: me.photosOk, theirs: !group && !!other?.photosOk };
    if (state === 'UNAVAILABLE') {
      return {
        ...base,
        messagingConsented: consented,
        needsVerification,
        photos,
        canSend: false,
        messages: [],
        olderCursor: null,
      };
    }
    let cursor: Date | undefined;
    if (before) {
      const anchor = await this.prisma.message.findFirst({
        where: { id: before, conversationId: c.id },
      });
      if (!anchor) throw notFound();
      cursor = anchor.createdAt;
    }
    const visible = this.visibleTo(userId, c.id, me.clearedAt);
    const rows = await this.prisma.message.findMany({
      where: { AND: [visible, ...(cursor ? [{ createdAt: { lt: cursor } }] : [])] },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE + 1,
      include: MESSAGE_PARTS(userId),
    });
    const page = rows.slice(0, PAGE).reverse();
    if (!before) {
      const unseen = page.some((m) => m.senderId !== userId && (!me.lastReadAt || m.createdAt > me.lastReadAt));
      await this.prisma.conversationMember.update({
        where: { id: me.id },
        data: { lastReadAt: new Date() },
      });
      if (unseen && !group) this.realtime.messagesRead(c.id, other.userId);
    }
    return {
      ...base,
      messagingConsented: consented,
      needsVerification,
      // A check-in opens for messages once one of the pair says yes.
      canSend: state === 'OPEN' && consented && !needsVerification && !base.checkIn?.waiting,
      photos,
      messages: page.map((m) => this.toView(m, userId, group ? null : other.lastReadAt, names)),
      olderCursor: rows.length > PAGE ? page[0]!.id : null,
    };
  }

  /** One message as its viewer sees it. `names` is set for check-ins (several people). */
  toView(m: MessageWithParts, userId: string, theirLastRead: Date | null = null, names: Map<string, string> | null = null, now = new Date()): MessageView {
    const mine = m.senderId === userId;
    const deleted = !!m.deletedAt;
    const gone = (r: { expiresAt: Date | null; deletedAt: Date | null }) => !!r.deletedAt || (!!r.expiresAt && r.expiresAt <= now);
    const reactions = new Map<string, { count: number; mine: boolean }>();
    for (const r of m.reactions) {
      const e = reactions.get(r.emoji) ?? { count: 0, mine: false };
      reactions.set(r.emoji, { count: e.count + 1, mine: e.mine || r.userId === userId });
    }
    let media: MessageView['media'] = null;
    if (m.media) {
      const opened = m.opens.some((o) => (mine ? o.userId !== userId : o.userId === userId));
      // The one replay (ADR 0057): you've closed it, not replayed it yet, and it's soon after.
      const own = m.opens.find((o) => o.userId === userId);
      const canReplay = !mine && m.viewOnce && !!own?.closedAt && !own.replayedAt && now.getTime() - own.closedAt.getTime() < REPLAY_WINDOW_SECONDS * 1000;
      media = {
        mime: m.media.mime,
        width: m.media.width,
        height: m.media.height,
        durationMs: m.media.durationMs,
        viewOnce: m.viewOnce,
        state: deleted || m.media.purgedAt ? 'GONE' : !m.viewOnce ? 'READY' : canReplay ? 'REPLAY' : opened ? 'OPENED' : mine ? 'SENT' : 'READY',
        replayed: mine && m.opens.some((o) => o.userId !== userId && !!o.replayedAt),
        // Our own check thought it may be sexual: it arrives blurred for the person receiving it.
        sensitive: !mine && m.media.sensitive,
      };
    }
    const r = m.replyTo;
    return {
      id: m.id,
      mine,
      kind: m.kind,
      text: deleted || (m.kind !== 'TEXT' && m.kind !== 'TIMER' && m.kind !== 'STICKER') ? '' : this.crypto.decrypt(m.bodyEncrypted),
      sentAt: m.createdAt.toISOString(),
      read: mine && !!theirLastRead && theirLastRead >= m.createdAt,
      ...(names ? { senderName: mine ? null : (names.get(m.senderId) ?? FALLBACK_FIRST) } : {}),
      deleted,
      replyTo: r
        ? {
            id: r.id,
            mine: r.senderId === userId,
            senderName: names && r.senderId !== userId ? (names.get(r.senderId) ?? FALLBACK_FIRST) : null,
            kind: r.kind,
            text: gone(r) || r.kind !== 'TEXT' ? null : this.crypto.decrypt(r.bodyEncrypted),
            deleted: gone(r),
          }
        : null,
      media,
      starred: m.stars.length > 0,
      reactions: [...reactions].map(([emoji, v]) => ({ emoji, ...v })),
      expiresAt: m.expiresAt?.toISOString() ?? null,
      canDeleteForEveryone:
        mine && !deleted && SENDABLE.includes(m.kind) && now.getTime() - m.createdAt.getTime() < DELETE_FOR_EVERYONE_HOURS * 3_600_000,
      edited: !!m.editedAt,
      canEdit: mine && !deleted && m.kind === 'TEXT' && now.getTime() - m.createdAt.getTime() < EDIT_MESSAGE_MINUTES * 60_000,
      saved: !!m.savedAt,
      canSave: !deleted && SENDABLE.includes(m.kind) && !m.viewOnce,
    };
  }

  // ─── Writing ──────────────────────────────────────────────────────────────

  /**
   * ADR 0046, widened by 0053: every chat (match, friend, circle, check-in) needs a verified,
   * unexpired ID before you can send. Reading still works.
   */
  private async needsVerification(db: Db, userId: string, _kind: string): Promise<boolean> {
    if (!this.config.verification.forMessaging) return false;
    // The App Store review world has no NIN to check (docs/app-store-submission.md).
    if (await db.user.count({ where: { id: userId, reviewDemo: true } })) return false;
    const ok = await db.verificationRecord.count({
      where: { userId, status: 'VERIFIED', expiresAt: { gt: new Date() } },
    });
    return ok === 0;
  }

  /** The separate, one-time MESSAGING consent (CLAUDE.md §6.3 — not bundled with introductions). */
  async agree(userId: string, id: string, requestId?: string): Promise<ConversationView> {
    await this.membership(this.prisma, userId, id);
    await this.prisma.$transaction((tx) =>
      this.consent.grant(tx, userId, 'MESSAGING', 'WEB_SETTINGS', requestId),
    );
    return this.view(userId, id);
  }

  /**
   * Everything that must hold before anyone sends anything here (text, media, voice), inside the
   * caller's transaction with the conversation locked. Returns who else should hear about it.
   */
  async sendGuard(tx: Db, userId: string, id: string) {
    const { c, other } = await this.membership(tx, userId, id);
    const group = c.kind === 'CHECK_IN';
    const others = c.members.filter((m) => m.userId !== userId);
    const closed = group
      ? conversationState(c) !== 'OPEN' || !!c.expiresAt || !others.length
      : c.status !== 'OPEN' || other.user.status !== 'ACTIVE';
    // A circle chat is open only while both are still shown in a circle they share.
    if (!closed && c.kind === 'CIRCLE' && !(await this.bothShown(tx, c.circleId, userId, other.userId))) {
      await this.settleCircleChats(tx, c.circleId ?? '', userId);
      const again = await tx.conversation.findUnique({ where: { id: c.id } });
      if (again?.status !== 'OPEN') {
        throw new AppError(HttpStatus.CONFLICT, 'CONVERSATION_CLOSED', CONVERSATION_STATE_MESSAGES.ENDED);
      }
    }
    if (closed) {
      throw new AppError(
        HttpStatus.CONFLICT,
        'CONVERSATION_CLOSED',
        CONVERSATION_STATE_MESSAGES[conversationState(c) === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'ENDED'],
      );
    }
    if (!(await this.consent.isActive(tx, userId, 'MESSAGING'))) {
      throw new AppError(HttpStatus.CONFLICT, 'CONSENT_REQUIRED', 'Please agree to how messages work before sending.');
    }
    if (await this.needsVerification(tx, userId, c.kind)) {
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'VERIFICATION_REQUIRED',
        'Verify your ID to start chatting. Everyone you chat with here has done the same.',
      );
    }
    const today = await tx.message.count({
      where: { conversationId: c.id, senderId: userId, createdAt: { gt: new Date(Date.now() - DAY) } },
    });
    if (today >= this.config.safety.messagesPerConversationPerDay) {
      throw new AppError(HttpStatus.TOO_MANY_REQUESTS, 'MESSAGE_LIMIT', "You've sent a lot of messages today. Please try again tomorrow.");
    }
    const to = others.filter((o) => o.user.status === 'ACTIVE').map((o) => o.userId);
    return { c, to };
  }

  /** A reply must answer a message you can see in the same chat. */
  async replyTarget(tx: Db, userId: string, conversationId: string, clearedAt: Date | null, replyToId?: string | null): Promise<string | null> {
    if (!replyToId) return null;
    const target = await tx.message.findFirst({
      where: { id: replyToId, deletedAt: null, ...this.visibleTo(userId, conversationId, clearedAt) },
      select: { id: true },
    });
    if (!target) throw notFound();
    return target.id;
  }

  /**
   * Writes a message (any kind) and does the bookkeeping every message needs: the chat's last
   * activity, the sender's read marker, the disappearing timer and a discreet notification.
   */
  async write(
    tx: Db,
    c: Conversation,
    userId: string,
    to: string[],
    data: { kind: MessageKind; text?: string; replyToId?: string | null; viewOnce?: boolean; notify?: boolean },
  ) {
    const now = new Date();
    const m = await tx.message.create({
      data: {
        conversationId: c.id,
        senderId: userId,
        kind: data.kind,
        bodyEncrypted: this.crypto.encrypt(data.text ?? ''),
        replyToId: data.replyToId ?? null,
        viewOnce: !!data.viewOnce,
        expiresAt: c.disappearSeconds && c.disappearSeconds > 0 ? new Date(now.getTime() + c.disappearSeconds * 1000) : null,
      },
      include: MESSAGE_PARTS(userId),
    });
    await tx.conversation.update({ where: { id: c.id }, data: { lastMessageAt: now } });
    const sent = SENDABLE.includes(data.kind) && c.kind !== 'CHECK_IN';
    await tx.conversationMember.updateMany({
      where: { conversationId: c.id, userId },
      data: { lastReadAt: now, ...(sent ? { lastSentDay: new Date(`${lagosDay(now)}T00:00:00Z`) } : {}) },
    });
    if (sent) await this.bumpStreak(tx, c.id, now);
    if (data.notify !== false) {
      // Nobody who muted this chat is notified (ADR 0057); the message still arrives.
      const muted = new Set(
        (await tx.conversationMember.findMany({ where: { conversationId: c.id, userId: { in: to }, mutedUntil: { gt: now } }, select: { userId: true } })).map((x) => x.userId),
      );
      const notify = to.filter((u) => !muted.has(u));
      if (notify.length) await this.notifications.record(tx, notify, 'NEW_MESSAGE', c.id);
    }
    return m;
  }

  /**
   * The streak (ADR 0057): when everyone in the chat has written today (Lagos time), today counts;
   * it grows if yesterday counted too, else it starts again at 1.
   */
  private async bumpStreak(tx: Db, conversationId: string, now: Date) {
    const today = lagosDay(now);
    const c = await tx.conversation.findUnique({ where: { id: conversationId }, select: { streakCount: true, streakDay: true, members: { select: { lastSentDay: true } } } });
    if (!c || c.members.length < 2) return;
    if (c.streakDay?.toISOString().slice(0, 10) === today) return;
    if (!c.members.every((m) => m.lastSentDay?.toISOString().slice(0, 10) === today)) return;
    const yesterday = lagosDay(new Date(now.getTime() - DAY));
    const count = c.streakDay?.toISOString().slice(0, 10) === yesterday ? c.streakCount + 1 : 1;
    await tx.conversation.update({ where: { id: conversationId }, data: { streakCount: count, streakDay: new Date(`${today}T00:00:00Z`) } });
  }

  async send(userId: string, id: string, raw: string, replyToId?: string | null): Promise<MessageView> {
    const text = cleanMessage(raw);
    if (!text || text.length > MAX_MESSAGE_LENGTH) {
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'VALIDATION_FAILED',
        `Messages can be up to ${MAX_MESSAGE_LENGTH} characters.`,
      );
    }
    const message = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${id}`);
      const { c, to } = await this.sendGuard(tx, userId, id);
      const me = c.members.find((x) => x.userId === userId)!;
      const reply = await this.replyTarget(tx, userId, c.id, me.clearedAt, replyToId);
      const m = await this.write(tx, c, userId, to, { kind: 'TEXT', text, replyToId: reply });
      return { m, members: [userId, ...to] };
    });
    this.realtime.messageSent(id, message.members);
    // Not audited: an append-only record of who messaged whom would itself be sensitive.
    return this.toView(message.m, userId);
  }

  /** Recent messages for a report, copied at report time (ADR 0010: kept 12 months). */
  async evidenceFor(db: Db, conversationId: string, reporterId: string, limit = 100) {
    const rows = await db.message.findMany({
      where: { conversationId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.reverse().map((m) => ({
      from: m.senderId === reporterId ? ('REPORTER' as const) : ('REPORTED' as const),
      text:
        m.deletedAt
          ? '[deleted]'
          : m.kind === 'TEXT'
            ? this.crypto.decrypt(m.bodyEncrypted)
            : m.kind === 'TIMER'
              ? `[disappearing messages: ${this.crypto.decrypt(m.bodyEncrypted)}s]`
              : `[${m.kind.toLowerCase()}]`,
      sentAt: m.createdAt.toISOString(),
    }));
  }

  /**
   * The report's own copies of media still held in this chat (ADR 0052): the reported item, then
   * the most recent others, so opening or deleting a snap later never removes the evidence.
   */
  async mediaEvidenceFor(db: Db, conversationId: string, reporterId: string, messageId?: string) {
    const rows = await db.message.findMany({
      where: {
        conversationId,
        deletedAt: null,
        media: { is: { data: { not: null } } },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: 'desc' },
      take: MEDIA_EVIDENCE,
      include: { media: true },
    });
    const picked = messageId
      ? await db.message.findFirst({ where: { id: messageId, conversationId, deletedAt: null }, include: { media: true } })
      : null;
    const all = [...(picked?.media?.data ? [picked] : []), ...rows.filter((r) => r.id !== picked?.id)].slice(0, MEDIA_EVIDENCE);
    return all.map((m) => ({
      sender: m.senderId === reporterId ? 'REPORTER' : 'REPORTED',
      kind: m.kind,
      mime: m.media!.mime,
      // Kept encrypted, as in the chat.
      data: m.media!.data!,
      sentAt: m.createdAt,
    }));
  }
}
