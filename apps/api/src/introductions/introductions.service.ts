import { HttpStatus, Injectable } from '@nestjs/common';
import type { IntroductionParty, IntroductionProposal, Prisma } from '@prisma/client';
import {
  CLOSED_MESSAGE,
  defaultDisclosure,
  reasonsFor,
  type BlockView,
  type DisclosureItem,
  type DisclosurePreview,
  type DisclosureSettings,
  type IntroductionDetail,
  type IntroductionStage,
  type IntroductionListItem,
  type IntroductionSummary,
  type MatchReason,
  pairKey,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { ConsentService } from '../consent/consent.service';
import { ConversationsService } from '../conversations/conversations.service';
import { RealtimeService } from '../realtime/realtime.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { MatchingService, OPEN_STATUSES } from '../matching/matching.service';
import { ParticipantsService } from '../participants/participants.service';
import { PhotosService } from '../participants/photos.service';
import { PrismaService, type Db } from '../prisma/prisma.service';

/** Closed introductions stay visible for a while, then drop off the list. */
const CLOSED_VISIBLE_MS = 30 * 86_400_000;

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const closed = () => new AppError(HttpStatus.CONFLICT, 'INTRODUCTION_CLOSED', CLOSED_MESSAGE);

type Loaded = IntroductionProposal & {
  parties: IntroductionParty[];
  facilitators: { userId: string; role: string; user: { preferredName: string | null } }[];
};

const LOAD = {
  parties: true,
  facilitators: { include: { user: { select: { preferredName: true } } } },
} satisfies Prisma.IntroductionProposalInclude;

/**
 * A participant's own introductions (CLAUDE.md §6.9, ADR 0005). Every query is scoped to the
 * caller's own party row; a proposal they are not part of — or one still QUEUED, which they have
 * not been asked about — is a 404. Every ending looks the same, so nobody learns who declined.
 */
@Injectable()
export class IntroductionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly consent: ConsentService,
    private readonly matching: MatchingService,
    private readonly participants: ParticipantsService,
    private readonly photos: PhotosService,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
  ) {}

  // ─── Reading ──────────────────────────────────────────────────────────────

  async list(userId: string, now = new Date()): Promise<IntroductionListItem[]> {
    const rows = await this.prisma.introductionProposal.findMany({
      where: {
        status: { not: 'QUEUED' },
        parties: { some: { userId } },
        OR: [{ closedAt: null }, { closedAt: { gt: new Date(now.getTime() - CLOSED_VISIBLE_MS) } }],
      },
      include: LOAD,
      orderBy: { activatedAt: 'desc' },
    });
    return Promise.all(
      rows.map(async (p) => {
        const s = this.summary(p, userId, now);
        const other = this.otherParty(p, userId);
        if (s.stage !== 'INTRODUCED' || !other.userId) {
          return { ...s, name: null, photo: false, conversationId: null };
        }
        // Mutual approval always shares the first name; the photo only if they chose to (ADR 0027).
        const theirs = await this.safePreview(other.userId);
        const [conversation, visible, photos] = await Promise.all([
          this.prisma.conversation.findUnique({ where: { proposalId: p.id }, select: { id: true } }),
          this.photos.visibleSubject(userId, p.id),
          this.prisma.profilePhoto.count({ where: { userId: other.userId } }),
        ]);
        return {
          ...s,
          name: theirs.afterMutualApproval.find((i) => i.label === 'First name')?.value ?? null,
          photo: visible === other.userId && photos > 0,
          conversationId: conversation?.id ?? null,
        };
      }),
    );
  }

  async detail(userId: string, id: string, now = new Date()): Promise<IntroductionDetail> {
    const p = await this.load(this.prisma, userId, id);
    const s = this.summary(p, userId, now);
    const other = this.otherParty(p, userId);
    const youShare = await this.participants.disclosurePreview(userId);
    const base = { ...s, youShare };
    if (s.stage === 'CLOSED' || !other.userId) {
      return {
        ...base,
        reasons: [],
        friendNote: null,
        them: [],
        closedMessage: CLOSED_MESSAGE,
        conversationId: null,
        theirPhoto: false,
      };
    }
    const theirs = await this.safePreview(other.userId);
    const introduced = s.stage === 'INTRODUCED';
    const them = introduced
      ? // Name and exact age first; the age band from the preview is superseded.
        [...theirs.afterMutualApproval, ...theirs.anonymousPreview.filter((i) => i.label !== 'Age')]
      : theirs.anonymousPreview;
    if (!introduced) {
      // First look at the anonymous preview is a disclosure event too (ADR 0005).
      await this.recordDisclosure(this.prisma, p.id, userId, other.userId, 'PREVIEW', them);
    }
    const settings = await this.disclosureOf(other.userId);
    return {
      ...base,
      reasons: reasonsFor(
        (p.reasons ?? []) as unknown as MatchReason[],
        settings,
        introduced ? 'MUTUAL' : 'PREVIEW',
      ),
      friendNote: p.noteEncrypted ? this.crypto.decrypt(p.noteEncrypted) : null,
      them,
      closedMessage: null,
      conversationId: introduced
        ? ((await this.prisma.conversation.findUnique({ where: { proposalId: p.id } }))?.id ?? null)
        : null,
      theirPhoto:
        introduced &&
        (await this.photos.visibleSubject(userId, p.id)) === other.userId &&
        (await this.prisma.profilePhoto.count({ where: { userId: other.userId } })) > 0,
    };
  }

  private summary(p: Loaded, userId: string, now: Date): IntroductionSummary {
    const me = p.parties.find((x) => x.userId === userId)!;
    return {
      id: p.id,
      stage: this.stageFor(p, me, now),
      source: this.sourceFor(p, me),
      respondBy:
        p.status === 'AWAITING_RESPONSES' && me.response === 'PENDING'
          ? p.expiresAt.toISOString()
          : null,
      createdAt: (p.activatedAt ?? p.createdAt).toISOString(),
    };
  }

  /**
   * Someone who already approved keeps seeing "waiting for them" until the response window ends,
   * so a decline cannot be told apart from silence.
   */
  private stageFor(p: IntroductionProposal, me: IntroductionParty, now: Date): IntroductionStage {
    if (p.status === 'CONFIRMED') return 'INTRODUCED';
    if (p.status === 'AWAITING_RESPONSES') {
      return me.response === 'PENDING' ? 'AWAITING_YOU' : 'AWAITING_THEM';
    }
    if (!p.confirmedAt && me.response === 'APPROVED' && p.expiresAt > now) return 'AWAITING_THEM';
    return 'CLOSED';
  }

  private sourceFor(p: Loaded, me: IntroductionParty): string {
    if (p.type === 'PLATFORM_DISCOVERED') return 'Suggested by MyAlárinà';
    if (p.type === 'OPEN_MATCH') return 'Met on MyAlárinà';
    if (p.type === 'CIRCLE_MATCH') {
      const name = p.facilitators.find((f) => f.role === 'INITIATOR')?.user.preferredName;
      return name ? `Met in ${name}'s circle` : 'Met in a circle';
    }
    if (p.initiatorNamed && me.addedById) {
      const name = p.facilitators.find((f) => f.userId === me.addedById)?.user.preferredName;
      if (name) return `Suggested by ${name}`;
    }
    return 'Suggested by a friend';
  }

  private otherParty(p: Loaded, userId: string): IntroductionParty {
    return p.parties.find((x) => x.userId !== userId)!;
  }

  private async load(db: Db, userId: string, id: string): Promise<Loaded> {
    const p = await db.introductionProposal.findFirst({
      where: { id, status: { not: 'QUEUED' }, parties: { some: { userId } } },
      include: LOAD,
    });
    if (!p) throw notFound();
    return p;
  }

  private async safePreview(userId: string): Promise<DisclosurePreview> {
    try {
      return await this.participants.disclosurePreview(userId);
    } catch {
      return { anonymousPreview: [], afterMutualApproval: [] };
    }
  }

  private async disclosureOf(userId: string): Promise<DisclosureSettings> {
    const s = defaultDisclosure();
    const rows = await this.prisma.disclosurePermission.findMany({ where: { userId } });
    for (const r of rows) s[r.field] = r.level;
    return s;
  }

  private async recordDisclosure(
    db: Db,
    proposalId: string,
    viewerId: string,
    subjectId: string,
    stage: 'PREVIEW' | 'MUTUAL',
    items: DisclosureItem[],
  ) {
    await db.disclosureEvent.createMany({
      data: [{ proposalId, viewerId, subjectId, stage, fields: items.map((i) => i.label) }],
      skipDuplicates: true,
    });
  }

  // ─── Responding ───────────────────────────────────────────────────────────

  /**
   * Approve. When both have approved, every rule is checked again (consent, verification,
   * availability, blocks, eligibility) before anything more is disclosed; if anything changed the
   * introduction quietly closes instead (CLAUDE.md §6.10 C).
   */
  async approve(userId: string, id: string, requestId?: string): Promise<IntroductionDetail> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `proposal:${id}`);
      const p = await this.load(tx, userId, id);
      const me = p.parties.find((x) => x.userId === userId)!;
      // Already approved: idempotent, even if it has since closed (that stays hidden until expiry).
      if (me.response === 'APPROVED') return;
      if (p.status !== 'AWAITING_RESPONSES' || p.expiresAt <= now || me.response === 'DECLINED') {
        throw closed();
      }
      if (!(await this.matching.ready(tx, now, [userId])).has(userId)) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'INTRODUCTION_NOT_READY',
          'Your matchmaking profile needs to be complete and available before you can say yes.',
        );
      }
      await this.consent.grant(tx, userId, 'INTRODUCTION_DISCLOSURE', 'WEB_SETTINGS', requestId);
      await tx.introductionParty.update({
        where: { id: me.id },
        data: { response: 'APPROVED', respondedAt: now },
      });
      await this.log(tx, userId, 'introduction.approved', p.id, requestId);

      const other = this.otherParty(p, userId);
      if (other.response !== 'APPROVED' || !other.userId) return;
      const check = await this.matching.pairStillValid(
        tx,
        userId,
        other.userId,
        now,
        p.type === 'PLATFORM_DISCOVERED',
      );
      const bothConsented =
        (await this.consent.isActive(tx, other.userId, 'INTRODUCTION_DISCLOSURE')) && check.ok;
      if (!bothConsented) {
        await tx.introductionProposal.update({
          where: { id: p.id },
          data: { status: 'CANCELLED', closedAt: now },
        });
        await this.log(tx, userId, 'introduction.cancelled_on_recheck', p.id, requestId);
        return;
      }
      await tx.introductionProposal.update({
        where: { id: p.id },
        data: { status: 'CONFIRMED', confirmedAt: now },
      });
      for (const [viewer, subject] of [
        [userId, other.userId],
        [other.userId, userId],
      ] as const) {
        const pv = await this.safePreview(subject);
        await this.recordDisclosure(tx, p.id, viewer, subject, 'MUTUAL', pv.afterMutualApproval);
      }
      // Messaging opens only now, after mutual approval and disclosure (CLAUDE.md §6.11).
      await this.conversations.openFor(tx, p.id, [userId, other.userId]);
      // The person approving is in the app; the one who said yes earlier may not be.
      await this.notifications.record(tx, [other.userId], 'INTRODUCTION_CONFIRMED', p.id);
      await this.log(tx, userId, 'introduction.confirmed', p.id, requestId);
    });
    await this.realtime.proposalChanged(id);
    return this.detail(userId, id);
  }

  /** Say no (before an introduction) or step back (after). The other person is never told why. */
  async decline(userId: string, id: string, requestId?: string): Promise<IntroductionDetail> {
    await this.close(userId, id, 'DECLINED', requestId);
    return this.detail(userId, id);
  }

  async withdraw(userId: string, id: string, requestId?: string): Promise<IntroductionDetail> {
    await this.close(userId, id, 'WITHDRAWN', requestId);
    return this.detail(userId, id);
  }

  private async close(
    userId: string,
    id: string,
    status: 'DECLINED' | 'WITHDRAWN',
    requestId?: string,
  ) {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `proposal:${id}`);
      const p = await this.load(tx, userId, id);
      if (!OPEN_STATUSES.includes(p.status)) {
        // Already closed (perhaps by the other person, still shown as waiting): just record
        // that this person stepped back too.
        const me = p.parties.find((x) => x.userId === userId)!;
        if (!p.confirmedAt && me.response === 'APPROVED') {
          await tx.introductionParty.update({
            where: { id: me.id },
            data: { response: 'DECLINED', respondedAt: now },
          });
        }
        return;
      }
      await this.closeAs(tx, p, userId, p.status === 'CONFIRMED' ? 'WITHDRAWN' : status, now);
      await this.log(tx, userId, `introduction.${status.toLowerCase()}`, p.id, requestId);
    });
    await this.realtime.proposalChanged(id);
  }

  private async closeAs(
    tx: Db,
    p: Loaded,
    userId: string,
    status: 'DECLINED' | 'WITHDRAWN' | 'BLOCKED',
    now: Date,
  ) {
    const me = p.parties.find((x) => x.userId === userId)!;
    if (!p.confirmedAt && me.response !== 'DECLINED') {
      await tx.introductionParty.update({
        where: { id: me.id },
        data: { response: 'DECLINED', respondedAt: now },
      });
    }
    await tx.introductionProposal.update({
      where: { id: p.id },
      data: { status, closedAt: now },
    });
    if (p.confirmedAt) {
      await this.conversations.closeForProposal(
        tx,
        p.id,
        status === 'BLOCKED' ? 'BLOCKED' : 'ENDED',
      );
    }
  }

  /** ADR 0010: one tap to end every conversation (e.g. after leaving matchmaking). */
  async endAll(userId: string, requestId?: string): Promise<number> {
    const open = await this.prisma.introductionProposal.findMany({
      where: { status: 'CONFIRMED', parties: { some: { userId } } },
      select: { id: true },
    });
    for (const p of open) await this.close(userId, p.id, 'WITHDRAWN', requestId);
    return open.length;
  }

  // ─── Blocking (CLAUDE.md §3.3, §6.8) ──────────────────────────────────────

  /** Block the other person: this closes the introduction and they are never suggested again. */
  async block(userId: string, id: string, requestId?: string): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `proposal:${id}`);
      const p = await this.load(tx, userId, id);
      const other = this.otherParty(p, userId);
      if (!other.userId) throw notFound();
      await tx.block.upsert({
        where: { blockerId_blockedId: { blockerId: userId, blockedId: other.userId } },
        update: {},
        create: { blockerId: userId, blockedId: other.userId, proposalId: p.id },
      });
      if (OPEN_STATUSES.includes(p.status)) await this.closeAs(tx, p, userId, 'BLOCKED', now);
      // Already ended: a block still hides the conversation for both (ADR 0010).
      await tx.conversation.updateMany({
        where: { proposalId: p.id, status: 'CLOSED' },
        data: { closeReason: 'BLOCKED' },
      });
      await this.log(tx, userId, 'block.created', p.id, requestId);
    });
    await this.realtime.proposalChanged(id);
  }

  async blocks(userId: string): Promise<BlockView[]> {
    const rows = await this.prisma.block.findMany({
      where: { blockerId: userId },
      include: { blocked: { select: { preferredName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const introduced = new Set(
      (
        await this.prisma.introductionProposal.findMany({
          where: { id: { in: rows.flatMap((r) => (r.proposalId ? [r.proposalId] : [])) } },
          select: { id: true, confirmedAt: true },
        })
      )
        .filter((p) => p.confirmedAt)
        .map((p) => p.id),
    );
    // Friends you blocked from a chat (ADR 0036): you knew their name.
    const friendKeys = new Set(
      (
        await this.prisma.conversation.findMany({
          where: { kind: 'FRIEND', friendKey: { in: rows.filter((r) => !r.proposalId).map((r) => pairKey(userId, r.blockedId)) } },
          select: { friendKey: true },
        })
      ).map((c) => c.friendKey),
    );
    // Blocked without an introduction (ADR 0053): a friend or a fellow circle member, whose name you knew.
    for (const r of rows) if (!r.proposalId) friendKeys.add(pairKey(userId, r.blockedId));
    return rows.map((r) => ({
      id: r.id,
      // A first name only if you were actually introduced (or friends); otherwise you never learned it.
      label:
        ((r.proposalId && introduced.has(r.proposalId)) || friendKeys.has(pairKey(userId, r.blockedId))) && r.blocked.preferredName
          ? r.blocked.preferredName
          : 'Someone from a suggested introduction',
      createdAt: r.createdAt.toISOString(),
    }));
  }

  /** Unblocking never re-proposes the pair: their history still prevents it. */
  async unblock(userId: string, blockId: string, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.block.deleteMany({ where: { id: blockId, blockerId: userId } });
      if (!count) throw notFound();
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: userId,
          action: 'block.removed',
          targetType: 'block',
          targetId: blockId,
          requestId,
        },
        tx,
      );
    });
  }

  private async log(tx: Db, userId: string, action: string, id: string, requestId?: string) {
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId: userId,
        action,
        targetType: 'introduction',
        targetId: id,
        requestId,
      },
      tx,
    );
  }
}
