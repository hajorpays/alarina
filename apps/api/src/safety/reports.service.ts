import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ReportCategory } from '@prisma/client';
import { pairKey, type ReportReceipt } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { ConversationsService } from '../conversations/conversations.service';
import { IntroductionsService } from '../introductions/introductions.service';
import { PrismaService, type Db } from '../prisma/prisma.service';

const DAY = 86_400_000;
const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");

/**
 * Participant reports (CLAUDE.md §6.11, §3.5). Anyone who was shown an introduction can report the
 * other person, with or without blocking them. The reported person is never told, and the report
 * itself never suspends anyone — a safety reviewer decides.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly conversations: ConversationsService,
    private readonly introductions: IntroductionsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async create(
    reporterId: string,
    dto: { introductionId?: string; conversationId?: string; userId?: string; category: ReportCategory; details?: string; block?: boolean; messageId?: string },
    requestId?: string,
  ): Promise<ReportReceipt> {
    const report = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `reports:${reporterId}`);
      // A friend or circle chat (ADR 0036, 0053): only its two members can report from it.
      const friendChat = dto.conversationId
        ? await tx.conversation.findFirst({
            where: { id: dto.conversationId, kind: { in: ['FRIEND', 'CIRCLE'] }, members: { some: { userId: reporterId } } },
            include: { members: true },
          })
        : null;
      // A person you know here (ADR 0053): a friend, a fellow member, or your circle's coordinator.
      const person = !dto.conversationId && !dto.introductionId && dto.userId && (await this.knows(tx, reporterId, dto.userId)) ? dto.userId : null;
      // Otherwise, only a party who has actually been asked about this introduction can report from it.
      const p = dto.introductionId
        ? await tx.introductionProposal.findFirst({
            where: {
              id: dto.introductionId,
              status: { not: 'QUEUED' },
              parties: { some: { userId: reporterId } },
            },
            include: { parties: true, conversation: true },
          })
        : null;
      const otherId = person ?? (friendChat
        ? friendChat.members.find((m) => m.userId !== reporterId)?.userId
        : p?.parties.find((x) => x.userId && x.userId !== reporterId)?.userId);
      if ((!p && !friendChat && !person) || !otherId) throw notFound();
      const conversationId = friendChat?.id ?? p?.conversation?.id;

      const since = new Date(Date.now() - DAY);
      if (
        (await tx.report.count({ where: { reporterId, createdAt: { gt: since } } })) >=
        this.config.safety.reportsPerDay
      ) {
        throw new AppError(
          HttpStatus.TOO_MANY_REQUESTS,
          'REPORT_LIMIT',
          'You have sent several reports today. If you are in danger, please contact the police (112).',
        );
      }
      const evidence = conversationId ? await this.conversations.evidenceFor(tx, conversationId, reporterId) : [];
      const details = dto.details?.trim();
      const r = await tx.report.create({
        data: {
          reporterId,
          reportedUserId: otherId,
          proposalId: p?.id ?? null,
          conversationId,
          category: dto.category,
          detailsEncrypted: details ? this.crypto.encrypt(details) : null,
          evidenceEncrypted: evidence.length ? this.crypto.encrypt(JSON.stringify(evidence)) : null,
          evidenceCount: evidence.length,
          retainUntil: new Date(Date.now() + this.config.safety.reportRetentionDays * DAY),
        },
      });
      // ADR 0052: the report keeps its own (still encrypted) copy of photos, videos and voice notes,
      // so a view-once item opening, disappearing or being deleted never removes the evidence.
      if (conversationId) {
        const media = await this.conversations.mediaEvidenceFor(tx, conversationId, reporterId, dto.messageId);
        if (media.length) await tx.reportMedia.createMany({ data: media.map((m) => ({ ...m, reportId: r.id })) });
      }
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: reporterId,
          action: 'report.created',
          targetType: 'report',
          targetId: r.id,
          metadata: {
            category: dto.category,
            from: person ? 'person' : friendChat ? 'chat' : 'introduction',
            evidence: evidence.length,
            block: Boolean(dto.block),
          },
          requestId,
        },
        tx,
      );
      return r;
    });
    if (dto.block) {
      if (dto.conversationId && !dto.introductionId) await this.conversations.blockFriend(reporterId, dto.conversationId, requestId);
      else if (dto.introductionId) await this.introductions.block(reporterId, dto.introductionId, requestId);
      else await this.blockPerson(reporterId, report.reportedUserId, requestId);
    }
    return this.toReceipt(report);
  }

  /**
   * Whether the reporter knows this person through MyAlárinà: accepted friends, members of the same
   * circle, or one coordinates a circle the other is in. Otherwise the report is a 404, so this
   * never confirms that anyone uses the app.
   */
  private async knows(db: Db, a: string, b: string): Promise<boolean> {
    if (a === b) return false;
    const [lowId, highId] = pairKey(a, b).split(':') as [string, string];
    const [friends, shared, coordinated] = await Promise.all([
      db.friendship.count({ where: { lowId, highId, status: 'ACCEPTED' } }),
      db.circleMember.count({ where: { userId: a, status: 'ACTIVE', circle: { members: { some: { userId: b, status: 'ACTIVE' } } } } }),
      db.circleMember.count({
        where: {
          status: 'ACTIVE',
          OR: [
            { userId: a, circle: { ownerId: b } },
            { userId: b, circle: { ownerId: a } },
          ],
        },
      }),
    ]);
    return friends + shared + coordinated > 0;
  }

  /** Block someone you know (ADR 0053): chats hidden, friendship ended, any introduction closed. */
  async blockPerson(userId: string, otherId: string, requestId?: string): Promise<void> {
    const proposals = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `block:${pairKey(userId, otherId)}`);
      await this.conversations.blockPerson(tx, userId, otherId);
      await this.audit.record({ actorType: 'USER', actorUserId: userId, action: 'block.created', targetType: 'user', targetId: otherId, requestId }, tx);
      return tx.introductionProposal.findMany({ where: { pairKey: pairKey(userId, otherId), parties: { some: { userId } } }, select: { id: true } });
    });
    for (const p of proposals) await this.introductions.block(userId, p.id, requestId).catch(() => undefined);
  }

  async mine(reporterId: string): Promise<ReportReceipt[]> {
    const rows = await this.prisma.report.findMany({
      where: { reporterId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => this.toReceipt(r));
  }

  private toReceipt(r: { id: string; category: ReportCategory; status: string; createdAt: Date }) {
    return {
      id: r.id,
      category: r.category,
      // The reporter learns that it was looked at — never what happened to the other person.
      status: r.status === 'RESOLVED' ? ('REVIEWED' as const) : ('RECEIVED' as const),
      createdAt: r.createdAt.toISOString(),
    };
  }
}
