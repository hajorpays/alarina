import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Conversation, ConversationCloseReason, Prisma } from '@prisma/client';
import {
  CONVERSATION_STATE_MESSAGES,
  MAX_MESSAGE_LENGTH,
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
        data: { kind: 'FRIEND', friendKey: key, members: { create: [{ userId }, { userId: friendId }] } },
      });
      return created.id;
    });
    return { conversationId: id };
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
      if (c.kind !== 'FRIEND') throw notFound();
      await tx.block.upsert({
        where: { blockerId_blockedId: { blockerId: userId, blockedId: other.userId } },
        update: {},
        create: { blockerId: userId, blockedId: other.userId },
      });
      const [lowId, highId] = pairKey(userId, other.userId).split(':') as [string, string];
      await tx.friendship.deleteMany({ where: { lowId, highId } });
      await tx.conversation.update({
        where: { id: c.id },
        data: { status: 'CLOSED', closeReason: 'BLOCKED', closedAt: c.closedAt ?? new Date() },
      });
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

  private async membership(db: Db, userId: string, id: string) {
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
  private checkInNames(c: WithPeople): Map<string, string> {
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
      // The matchmaker sees the pair; each of the pair sees who asked.
      name: state === 'UNAVAILABLE' ? null : mine ? pair.join(' & ') : (asker ? (names.get(asker) ?? FALLBACK_FIRST) : FALLBACK_FIRST),
      state,
      stateMessage:
        state === 'OPEN'
          ? null
          : state === 'UNAVAILABLE'
            ? CONVERSATION_STATE_MESSAGES.UNAVAILABLE
            : c.status === 'OPEN' || c.closeReason === 'NO_REPLY'
              ? 'Nobody replied, so this check-in closed.'
              : 'This check-in has ended.',
      unread,
      lastMessageAt: state === 'UNAVAILABLE' ? null : (c.lastMessageAt?.toISOString() ?? null),
      lastMessage: null,
      checkIn,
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
      const other = c.members.find((m) => m.userId !== userId)!;
      const state = conversationState(c);
      const unread =
        state === 'UNAVAILABLE'
          ? 0
          : await this.prisma.message.count({
              where: {
                conversationId: c.id,
                senderId: { not: userId },
                ...(me.lastReadAt ? { createdAt: { gt: me.lastReadAt } } : {}),
              },
            });
      const last =
        state === 'UNAVAILABLE'
          ? null
          : await this.prisma.message.findFirst({ where: { conversationId: c.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
      const group = c.kind === 'CHECK_IN';
      out.push({
        ...(group ? await this.checkInSummary(c, userId, unread) : this.summary(c, other, state, unread)),
        lastMessage: last
          ? {
              text: this.crypto.decrypt(last.bodyEncrypted),
              mine: last.senderId === userId,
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
    return {
      id: c.id,
      kind: c.kind,
      introductionId: friend ? null : c.proposalId,
      friendId: friend && state !== 'UNAVAILABLE' ? other.userId : null,
      name: state === 'UNAVAILABLE' || other.user.status === 'DELETED' ? null : other.user.preferredName,
      state,
      stateMessage: state === 'OPEN' ? null : CONVERSATION_STATE_MESSAGES[state],
      unread,
      lastMessageAt: state === 'UNAVAILABLE' ? null : (c.lastMessageAt?.toISOString() ?? null),
      lastMessage: null,
      checkIn: null,
    };
  }

  /** A page of messages (newest last). Opening the latest page marks it read. */
  async view(userId: string, id: string, before?: string): Promise<ConversationView> {
    const { c, me, other } = await this.membership(this.prisma, userId, id);
    const state = conversationState(c);
    const consented = await this.consent.isActive(this.prisma, userId, 'MESSAGING');
    const group = c.kind === 'CHECK_IN';
    const base = group ? await this.checkInSummary(c, userId, 0) : this.summary(c, other, state, 0);
    const names = group ? this.checkInNames(c) : null;
    if (state === 'UNAVAILABLE') {
      return {
        ...base,
        messagingConsented: consented,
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
    const rows = await this.prisma.message.findMany({
      where: { conversationId: c.id, ...(cursor ? { createdAt: { lt: cursor } } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE + 1,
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
      // A check-in opens for messages once one of the pair says yes.
      canSend: state === 'OPEN' && consented && !base.checkIn?.waiting,
      messages: page.map((m) =>
        names
          ? { ...this.toView(m, userId), senderName: m.senderId === userId ? null : (names.get(m.senderId) ?? FALLBACK_FIRST) }
          : this.toView(m, userId, other.lastReadAt),
      ),
      olderCursor: rows.length > PAGE ? page[0]!.id : null,
    };
  }

  private toView(
    m: { id: string; senderId: string; bodyEncrypted: string; createdAt: Date },
    userId: string,
    theirLastRead: Date | null = null,
  ): MessageView {
    const mine = m.senderId === userId;
    return {
      id: m.id,
      mine,
      text: this.crypto.decrypt(m.bodyEncrypted),
      sentAt: m.createdAt.toISOString(),
      read: mine && !!theirLastRead && theirLastRead >= m.createdAt,
    };
  }

  // ─── Writing ──────────────────────────────────────────────────────────────

  /** The separate, one-time MESSAGING consent (CLAUDE.md §6.3 — not bundled with introductions). */
  async agree(userId: string, id: string, requestId?: string): Promise<ConversationView> {
    await this.membership(this.prisma, userId, id);
    await this.prisma.$transaction((tx) =>
      this.consent.grant(tx, userId, 'MESSAGING', 'WEB_SETTINGS', requestId),
    );
    return this.view(userId, id);
  }

  async send(userId: string, id: string, raw: string): Promise<MessageView> {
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
      const { c, other } = await this.membership(tx, userId, id);
      const group = c.kind === 'CHECK_IN';
      const others = c.members.filter((m) => m.userId !== userId);
      const closed = group
        ? conversationState(c) !== 'OPEN' || !!c.expiresAt || !others.length
        : c.status !== 'OPEN' || other.user.status !== 'ACTIVE';
      if (closed) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'CONVERSATION_CLOSED',
          CONVERSATION_STATE_MESSAGES[
            conversationState(c) === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'ENDED'
          ],
        );
      }
      if (!(await this.consent.isActive(tx, userId, 'MESSAGING'))) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'CONSENT_REQUIRED',
          'Please agree to how messages work before sending.',
        );
      }
      const today = await tx.message.count({
        where: {
          conversationId: c.id,
          senderId: userId,
          createdAt: { gt: new Date(Date.now() - DAY) },
        },
      });
      if (today >= this.config.safety.messagesPerConversationPerDay) {
        throw new AppError(
          HttpStatus.TOO_MANY_REQUESTS,
          'MESSAGE_LIMIT',
          "You've sent a lot of messages today. Please try again tomorrow.",
        );
      }
      const now = new Date();
      const m = await tx.message.create({
        data: { conversationId: c.id, senderId: userId, bodyEncrypted: this.crypto.encrypt(text) },
      });
      await tx.conversation.update({ where: { id: c.id }, data: { lastMessageAt: now } });
      await tx.conversationMember.updateMany({
        where: { conversationId: c.id, userId },
        data: { lastReadAt: now },
      });
      const to = others.filter((o) => o.user.status === 'ACTIVE').map((o) => o.userId);
      await this.notifications.record(tx, to, 'NEW_MESSAGE', c.id);
      return { m, members: [userId, ...to] };
    });
    this.realtime.messageSent(id, message.members);
    // Not audited: an append-only record of who messaged whom would itself be sensitive.
    return this.toView(message.m, userId);
  }

  /** Recent messages for a report, copied at report time (ADR 0010: kept 12 months). */
  async evidenceFor(db: Db, conversationId: string, reporterId: string, limit = 100) {
    const rows = await db.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.reverse().map((m) => ({
      from: m.senderId === reporterId ? ('REPORTER' as const) : ('REPORTED' as const),
      text: this.crypto.decrypt(m.bodyEncrypted),
      sentAt: m.createdAt.toISOString(),
    }));
  }
}
