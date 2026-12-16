import { HttpStatus, Injectable } from '@nestjs/common';
import type { HelpMessage, HelpRequest, HelpStatus as DbHelpStatus } from '@prisma/client';
import {
  MAX_OPEN_HELP_REQUESTS,
  type HelpAdminSummary,
  type HelpAdminThread,
  type HelpMessageView,
  type HelpRequestSummary,
  type HelpThread,
  type HelpTopic,
  type HelpVia,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { cleanMessage } from '../conversations/conversations.service';
import { CryptoService } from '../crypto/crypto.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService, type Db } from '../prisma/prisma.service';

const DAY = 86_400_000;
/** New requests a member can start in a day. */
const PER_DAY = 10;
/** Messages a member can add to one request in a day. */
const MESSAGES_PER_DAY = 30;
const PREVIEW = 120;

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const first = (n?: string | null) => n?.trim().split(/\s+/)[0] || null;

type WithMessages = HelpRequest & { messages: HelpMessage[] };

/**
 * Help (ADR 0053): a member writes to the MyAlárinà team (from Help, or by telling their companion)
 * and the team replies in the same thread. Only the member and support staff can read it. Staff are
 * never named to the member, and every staff read and reply is audited. Text only, encrypted.
 */
@Injectable()
export class HelpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ─── Members ──────────────────────────────────────────────────────────────

  async mine(userId: string): Promise<HelpRequestSummary[]> {
    const rows = await this.prisma.helpRequest.findMany({
      where: { userId },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { lastMessageAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => this.summary(r));
  }

  async create(userId: string, dto: { topic: HelpTopic; message: string; via?: HelpVia }, requestId?: string): Promise<HelpThread> {
    const text = this.text(dto.message);
    const id = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `help:${userId}`);
      const [open, today] = await Promise.all([
        tx.helpRequest.count({ where: { userId, status: { not: 'CLOSED' } } }),
        tx.helpRequest.count({ where: { userId, createdAt: { gt: new Date(Date.now() - DAY) } } }),
      ]);
      if (open >= MAX_OPEN_HELP_REQUESTS) {
        throw new AppError(HttpStatus.CONFLICT, 'HELP_LIMIT', 'You have a few requests open already. Add to one of those and we’ll pick it up.');
      }
      if (today >= PER_DAY) {
        throw new AppError(HttpStatus.TOO_MANY_REQUESTS, 'HELP_LIMIT', 'That’s a lot for one day. We’ve got your messages and will reply soon.');
      }
      const r = await tx.helpRequest.create({
        data: {
          userId,
          topic: dto.topic,
          via: dto.via ?? 'HELP_CENTER',
          memberReadAt: new Date(),
          messages: { create: { bodyEncrypted: this.crypto.encrypt(text) } },
        },
      });
      await this.audit.record(
        { actorType: 'USER', actorUserId: userId, action: 'help.requested', targetType: 'help_request', targetId: r.id, metadata: { topic: dto.topic, via: dto.via ?? 'HELP_CENTER' }, requestId },
        tx,
      );
      return r.id;
    });
    return this.thread(userId, id);
  }

  /** One of your requests, which marks the team's replies read. */
  async thread(userId: string, id: string): Promise<HelpThread> {
    const r = await this.prisma.helpRequest.findFirst({ where: { id, userId }, include: { messages: { orderBy: { createdAt: 'asc' } } } });
    if (!r) throw notFound();
    const view = { ...this.summary(r), unread: false, messages: r.messages.map((m) => this.message(m)) };
    await this.prisma.helpRequest.update({ where: { id }, data: { memberReadAt: new Date() } });
    return view;
  }

  async reply(userId: string, id: string, message: string, requestId?: string): Promise<HelpThread> {
    const text = this.text(message);
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `help-request:${id}`);
      const r = await tx.helpRequest.findFirst({ where: { id, userId } });
      if (!r) throw notFound();
      const today = await tx.helpMessage.count({ where: { requestId: id, fromStaff: false, createdAt: { gt: new Date(Date.now() - DAY) } } });
      if (today >= MESSAGES_PER_DAY) {
        throw new AppError(HttpStatus.TOO_MANY_REQUESTS, 'HELP_LIMIT', 'We’ve got your messages and will reply soon.');
      }
      const now = new Date();
      await tx.helpMessage.create({ data: { requestId: id, bodyEncrypted: this.crypto.encrypt(text), createdAt: now } });
      // Writing again reopens a closed request: the team sees it in their queue.
      await tx.helpRequest.update({ where: { id }, data: { status: 'OPEN', closedAt: null, lastMessageAt: now, memberReadAt: now } });
      await this.audit.record({ actorType: 'USER', actorUserId: userId, action: 'help.member_replied', targetType: 'help_request', targetId: id, requestId }, tx);
    });
    return this.thread(userId, id);
  }

  async close(userId: string, id: string, requestId?: string): Promise<HelpThread> {
    const r = await this.prisma.helpRequest.findFirst({ where: { id, userId } });
    if (!r) throw notFound();
    if (r.status !== 'CLOSED') {
      await this.prisma.helpRequest.update({ where: { id }, data: { status: 'CLOSED', closedAt: new Date() } });
      await this.audit.record({ actorType: 'USER', actorUserId: userId, action: 'help.closed', targetType: 'help_request', targetId: id, requestId });
    }
    return this.thread(userId, id);
  }

  /** Unread team replies, for the badge on Help. */
  async unread(userId: string): Promise<{ unread: number }> {
    const rows = await this.prisma.helpRequest.findMany({ where: { userId, status: 'ANSWERED' }, select: { lastMessageAt: true, memberReadAt: true } });
    return { unread: rows.filter((r) => !r.memberReadAt || r.memberReadAt < r.lastMessageAt).length };
  }

  // ─── Support staff ────────────────────────────────────────────────────────

  async adminList(staffId: string, status: 'OPEN' | 'ANSWERED' | 'CLOSED', requestId?: string): Promise<HelpAdminSummary[]> {
    const rows = await this.prisma.helpRequest.findMany({
      where: { status },
      include: { user: { select: { preferredName: true } }, messages: { orderBy: { createdAt: 'desc' }, take: 1 }, _count: { select: { messages: true } } },
      // Oldest waiting first: nobody is left behind.
      orderBy: { lastMessageAt: status === 'OPEN' ? 'asc' : 'desc' },
      take: 100,
    });
    await this.audit.record({ actorType: 'ADMIN', actorUserId: staffId, action: 'help.queue_viewed', targetType: 'help_request', metadata: { status, count: rows.length }, requestId });
    return rows.map((r) => ({
      id: r.id,
      topic: r.topic,
      via: r.via,
      status: r.status,
      memberName: first(r.user.preferredName),
      preview: this.preview(r.messages[0]),
      messages: r._count.messages,
      lastMessageAt: r.lastMessageAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async adminThread(staffId: string, id: string, requestId?: string): Promise<HelpAdminThread> {
    const r = await this.prisma.helpRequest.findUnique({
      where: { id },
      include: { user: { select: { id: true, preferredName: true } }, messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!r) throw notFound();
    // Nobody handles their own request.
    if (r.user.id === staffId) throw notFound();
    await this.audit.record({ actorType: 'ADMIN', actorUserId: staffId, action: 'help.viewed', targetType: 'help_request', targetId: id, requestId });
    return {
      id: r.id,
      topic: r.topic,
      via: r.via,
      status: r.status,
      memberName: first(r.user.preferredName),
      preview: this.preview(r.messages[r.messages.length - 1]),
      messages: r.messages.length,
      lastMessageAt: r.lastMessageAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      thread: r.messages.map((m) => this.message(m)),
    };
  }

  async adminReply(staffId: string, id: string, message: string, requestId?: string): Promise<HelpAdminThread> {
    const text = this.text(message);
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `help-request:${id}`);
      const r = await tx.helpRequest.findUnique({ where: { id } });
      if (!r || r.userId === staffId) throw notFound();
      const now = new Date();
      await tx.helpMessage.create({ data: { requestId: id, fromStaff: true, staffId, bodyEncrypted: this.crypto.encrypt(text), createdAt: now } });
      await tx.helpRequest.update({ where: { id }, data: { status: 'ANSWERED', closedAt: null, lastMessageAt: now } });
      // The usual generic nudge: never says it's about support, or what it says.
      await this.notifications.record(tx, [r.userId], 'SUPPORT_REPLY', id);
      await this.audit.record({ actorType: 'ADMIN', actorUserId: staffId, action: 'help.replied', targetType: 'help_request', targetId: id, requestId }, tx);
    });
    return this.adminThread(staffId, id, requestId);
  }

  async adminSetStatus(staffId: string, id: string, status: 'OPEN' | 'CLOSED', requestId?: string): Promise<HelpAdminThread> {
    const r = await this.prisma.helpRequest.findUnique({ where: { id } });
    if (!r || r.userId === staffId) throw notFound();
    await this.prisma.helpRequest.update({ where: { id }, data: { status, closedAt: status === 'CLOSED' ? new Date() : null } });
    await this.audit.record({ actorType: 'ADMIN', actorUserId: staffId, action: status === 'CLOSED' ? 'help.closed' : 'help.reopened', targetType: 'help_request', targetId: id, requestId });
    return this.adminThread(staffId, id, requestId);
  }

  /** Closed requests are deleted this many days after closing (maintenance sweep). */
  async sweep(db: Db, retentionDays: number, now = new Date()): Promise<number> {
    const res = await db.helpRequest.deleteMany({ where: { status: 'CLOSED', closedAt: { lt: new Date(now.getTime() - retentionDays * DAY) } } });
    return res.count;
  }

  /** Whether a support nudge is still worth sending (the member hasn't read the reply yet). */
  async replyUnread(userId: string, id: string): Promise<boolean> {
    const r = await this.prisma.helpRequest.findFirst({ where: { id, userId, status: 'ANSWERED' }, select: { lastMessageAt: true, memberReadAt: true } });
    return !!r && (!r.memberReadAt || r.memberReadAt < r.lastMessageAt);
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private text(raw: string): string {
    const t = cleanMessage(raw);
    if (!t) throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Please write a message.');
    return t;
  }

  private message(m: HelpMessage): HelpMessageView {
    return { id: m.id, fromTeam: m.fromStaff, text: this.crypto.decrypt(m.bodyEncrypted), sentAt: m.createdAt.toISOString() };
  }

  private preview(m?: HelpMessage): string {
    if (!m) return '';
    const t = this.crypto.decrypt(m.bodyEncrypted).replace(/\s+/g, ' ');
    return t.length > PREVIEW ? `${t.slice(0, PREVIEW - 1)}…` : t;
  }

  private summary(r: WithMessages): HelpRequestSummary {
    const status: DbHelpStatus = r.status;
    return {
      id: r.id,
      topic: r.topic,
      via: r.via,
      status,
      preview: this.preview(r.messages[r.messages.length - 1]),
      unread: status === 'ANSWERED' && (!r.memberReadAt || r.memberReadAt < r.lastMessageAt),
      lastMessageAt: r.lastMessageAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
    };
  }
}
