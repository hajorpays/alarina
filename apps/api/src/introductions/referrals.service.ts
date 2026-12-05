import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { FacilitatorRole, NetworkReferral, ProposalType } from '@prisma/client';
import {
  CIRCLE_COVERS,
  CIRCLE_OPENS_AT,
  type AskableCircle,
  type AskResult,
  referralLink,
  referralMessage,
  referrerVisibleStatus,
  type ReferralCreated,
  type ReferralReceived,
  type ReferralSent,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { MatchingService } from '../matching/matching.service';
import { ParticipantsService } from '../participants/participants.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import type {
  CreateReferralDto,
  ForwardReferralDto,
  HelpRequestDto,
  SuggestFromReferralDto,
} from './dto';
import { SuggestionsService } from './suggestions.service';
import { CirclesService } from '../circles/circles.service';
import type { AskCircleDto } from './dto';

const DAY = 86_400_000;
const FALLBACK_NAME = 'A friend';
/** A referral may be passed on once: A → C → E at most (ADR 0015). */
const MAX_CHAIN = 2;

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const invalidLink = () =>
  new AppError(
    HttpStatus.NOT_FOUND,
    'REFERRAL_INVALID',
    "This link isn't valid any more. Ask your friend to send a new one.",
  );

/**
 * Network referrals (CLAUDE.md §6.10 B, ADR 0006). A refers B — who has made A a
 * TRUSTED_MATCHMAKER — to matchmaker C through a single-use link. C sees only B's anonymous
 * preview, never B's name, contact or answers, and may suggest someone from their own circle.
 * A referral is not consent: B and the suggested person each approve independently later.
 */
@Injectable()
export class ReferralsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly matching: MatchingService,
    private readonly participants: ParticipantsService,
    private readonly suggestions: SuggestionsService,
    private readonly circles: CirclesService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly notifications: NotificationsService,
  ) {}

  // ─── Referrer (A) ─────────────────────────────────────────────────────────

  /**
   * Ask a circle's coordinator about one to three people, for one specific thing (ADR 0044):
   * a match from their members, a 24-hour pass, or an invitation to join. People already asked
   * about there are skipped. Each still counts towards your daily limit.
   */
  async ask(referrerId: string, dto: AskCircleDto, requestId?: string): Promise<AskResult> {
    return this.prisma.$transaction(async (tx) => {
      let sent = 0;
      let skipped = 0;
      for (const ref of dto.people) {
        const [kind, id] = ref.split(':') as ['circle' | 'trust', string];
        const subjectId = await this.subjectOf(tx, referrerId, kind === 'circle' ? { memberId: id } : { trustId: id });
        await this.suggestions.enforceDailyLimit(tx, referrerId);
        const target = (await this.askable(referrerId, tx)).find((c) => c.circleId === dto.circleId);
        if (!target || target.ownerId === subjectId) throw notFound();
        const open = await tx.networkReferral.count({
          where: { subjectId, recipientId: target.ownerId, status: { in: ['PENDING', 'EXPLORING'] } },
        });
        if (open) {
          skipped++;
          continue;
        }
        const r = await tx.networkReferral.create({
          data: {
            kind: 'MATCHMAKER_REFERRAL',
            referrerId,
            subjectId,
            recipientId: target.ownerId,
            circleId: dto.circleId,
            ask: dto.ask,
            status: 'EXPLORING',
            noteEncrypted: dto.note?.trim() ? this.crypto.encrypt(dto.note.trim()) : null,
            expiresAt: new Date(Date.now() + this.config.matching.referralTtlDays * DAY),
          },
        });
        await this.notifications.record(tx, [target.ownerId], 'HELP_REQUESTED', r.id);
        await this.log(tx, referrerId, 'referral.created', r.id, requestId);
        sent++;
      }
      if (!sent) throw new AppError(HttpStatus.CONFLICT, 'REFERRAL_INVALID', 'You’ve already asked them about everyone you picked.');
      return { sent, skipped };
    });
  }

  /** Someone you may ask about: a member of your own circle, or a friend who made you a trusted matchmaker. */
  private async subjectOf(tx: Db, referrerId: string, by: { memberId: string } | { trustId: string }): Promise<string> {
    if ('memberId' in by) {
      const m = await tx.circleMember.findFirst({
        where: { id: by.memberId, status: 'ACTIVE', circle: { ownerId: referrerId }, user: { participantProfile: { status: 'ACTIVE' } } },
      });
      if (!m) throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', 'Choose a friend from your circle who has finished setting up.');
      return m.userId;
    }
    const grant = await tx.trustedCircleMember.findFirst({
      where: { id: by.trustId, matchmakerId: referrerId, status: 'ACTIVE', permission: 'TRUSTED_MATCHMAKER', participant: { participantProfile: { status: 'ACTIVE' } } },
    });
    if (!grant) throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', 'You can refer a friend once they have made you a trusted matchmaker.');
    return grant.participantId;
  }

  /**
   * The coordinator says yes to a PASS or JOIN ask (ADR 0044). The person gets the pass, or an
   * invitation they answer themselves. The asker sees only that it was answered.
   */
  async grant(userId: string, id: string, requestId?: string): Promise<ReferralReceived[]> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.ownReceived(tx, userId, id);
      if (r.ask === 'MATCH' || !r.circleId) {
        throw new AppError(HttpStatus.CONFLICT, 'REFERRAL_INVALID', 'Suggest someone for this one instead.');
      }
      if (r.ask === 'PASS') await this.circles.passFromReferral(tx, userId, r.circleId, r.subjectId, requestId);
      else await this.circles.inviteFromReferral(tx, userId, r.circleId, r.subjectId, requestId);
      await tx.networkReferral.update({ where: { id: r.id }, data: { status: 'SUGGESTED', closedAt: new Date(), tokenHash: null } });
      await this.log(tx, userId, r.ask === 'PASS' ? 'referral.pass_given' : 'referral.invited', r.id, requestId);
    });
    return this.received(userId);
  }

  async create(referrerId: string, dto: CreateReferralDto, requestId?: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.suggestions.enforceDailyLimit(tx, referrerId);
      if (dto.memberId) {
        // ADR 0031: joining someone's circle is asking them for help finding a partner, so its
        // recommender may refer an active member on to another recommender.
        const m = await tx.circleMember.findFirst({
          where: {
            id: dto.memberId,
            status: 'ACTIVE',
            circle: { ownerId: referrerId },
            user: { participantProfile: { status: 'ACTIVE' } },
          },
        });
        if (!m) {
          throw new AppError(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'VALIDATION_FAILED',
            'Choose a friend from your circle who has finished setting up.',
          );
        }
        return this.send(tx, referrerId, m.userId, null, dto.note, dto.circleId, requestId);
      }
      const grant = await tx.trustedCircleMember.findFirst({
        where: {
          id: dto.trustId,
          matchmakerId: referrerId,
          status: 'ACTIVE',
          permission: 'TRUSTED_MATCHMAKER',
          participant: { participantProfile: { status: 'ACTIVE' } },
        },
      });
      if (!grant) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'VALIDATION_FAILED',
          'You can refer a friend once they have made you a trusted matchmaker.',
        );
      }
      return this.send(tx, referrerId, grant.participantId, null, dto.note, dto.circleId, requestId);
    });
  }

  /**
   * Circles `userId` may ask: run by a friend (PUBLIC or FRIENDS) or by a member of one of their
   * own circles (PUBLIC, or FRIENDS when they're also friends), open (two or more singles), and
   * not their own. Never PRIVATE circles, never anyone else's.
   */
  async askable(userId: string, db: Db = this.prisma): Promise<AskableCircle[]> {
    const [friendships, members] = await Promise.all([
      db.friendship.findMany({ where: { status: 'ACCEPTED', OR: [{ lowId: userId }, { highId: userId }] }, select: { lowId: true, highId: true } }),
      db.circleMember.findMany({ where: { status: 'ACTIVE', circle: { ownerId: userId } }, select: { userId: true } }),
    ]);
    const friends = new Set(friendships.map((f) => (f.lowId === userId ? f.highId : f.lowId)));
    const mine = new Set(members.map((m) => m.userId));
    const people = [...new Set([...friends, ...mine])].filter((id) => id !== userId);
    if (!people.length) return [];
    const blocks = await db.block.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] }, select: { blockerId: true, blockedId: true } });
    const blocked = new Set(blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId)));
    const circles = await db.circle.findMany({
      where: {
        ownerId: { in: people.filter((id) => !blocked.has(id)) },
        owner: { status: 'ACTIVE' },
        OR: [{ visibility: 'PUBLIC' }, { visibility: 'FRIENDS', ownerId: { in: [...friends] } }],
      },
      include: { owner: { select: { preferredName: true } }, _count: { select: { members: { where: { status: 'ACTIVE' } } } } },
      take: 200,
    });
    const photos = await db.profilePhoto.groupBy({ by: ['userId'], where: { userId: { in: circles.map((c) => c.ownerId) }, position: 0 } });
    const withPhoto = new Set(photos.map((p) => p.userId));
    return circles
      .filter((c) => c._count.members >= CIRCLE_OPENS_AT)
      .map((c) => ({
        circleId: c.id,
        name: c.name ?? `${c.owner.preferredName ?? FALLBACK_NAME}'s Singles Circle`,
        ownerName: c.owner.preferredName ?? FALLBACK_NAME,
        ownerId: c.ownerId,
        cover: c.cover && c.cover in CIRCLE_COVERS ? c.cover : null,
        how: friends.has(c.ownerId) ? ('FRIEND' as const) : ('YOUR_MEMBER' as const),
        ownerPhoto: withPhoto.has(c.ownerId),
      }))
      .sort((a, b) => a.ownerName.localeCompare(b.ownerName));
  }

  /**
   * With a circle: straight to its coordinator, who sees it in "Waiting for you" (no link).
   * Without: the older single-use link.
   */
  private async send(
    tx: Db,
    referrerId: string,
    subjectId: string,
    parent: NetworkReferral | null,
    note: string | undefined,
    circleId: string | undefined,
    requestId?: string,
  ): Promise<ReferralCreated> {
    if (!circleId) return this.issue(tx, referrerId, subjectId, parent, note, requestId);
    const target = (await this.askable(referrerId, tx)).find((c) => c.circleId === circleId);
    // Not one you may ask, or it's the person's own circle: the same "not found".
    if (!target || target.ownerId === subjectId) throw notFound();
    const ttl = new Date(Date.now() + this.config.matching.referralTtlDays * DAY);
    const open = await tx.networkReferral.count({
      where: { subjectId, recipientId: target.ownerId, status: { in: ['PENDING', 'EXPLORING'] } },
    });
    if (open) throw new AppError(HttpStatus.CONFLICT, 'REFERRAL_INVALID', 'You’ve already asked them about this friend.');
    const r = await tx.networkReferral.create({
      data: {
        kind: 'MATCHMAKER_REFERRAL',
        referrerId,
        subjectId,
        parentId: parent?.id,
        recipientId: target.ownerId,
        status: 'EXPLORING',
        noteEncrypted: note?.trim() ? this.crypto.encrypt(note.trim()) : null,
        expiresAt: parent && parent.expiresAt < ttl ? parent.expiresAt : ttl,
      },
      include: { subject: { select: { preferredName: true } } },
    });
    await this.notifications.record(tx, [target.ownerId], 'HELP_REQUESTED', r.id);
    await this.log(tx, referrerId, parent ? 'referral.forwarded' : 'referral.created', r.id, requestId);
    return { referral: this.toSent(r, target.ownerName), link: null, message: null, whatsappUrl: null };
  }

  private async issue(
    tx: Db,
    referrerId: string,
    subjectId: string,
    parent: NetworkReferral | null,
    note: string | undefined,
    requestId?: string,
  ): Promise<ReferralCreated> {
    const me = await tx.user.findUniqueOrThrow({
      where: { id: referrerId },
      select: { preferredName: true },
    });
    if (!me.preferredName) {
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'NAME_REQUIRED',
        'Add the name your friends know you by first.',
      );
    }
    const token = this.crypto.randomToken(32);
    const ttl = new Date(Date.now() + this.config.matching.referralTtlDays * DAY);
    const r = await tx.networkReferral.create({
      data: {
        kind: 'MATCHMAKER_REFERRAL',
        referrerId,
        subjectId,
        parentId: parent?.id,
        tokenHash: this.crypto.sha256(token),
        noteEncrypted: note?.trim() ? this.crypto.encrypt(note.trim()) : null,
        // A passed-on referral never outlives the one it came from.
        expiresAt: parent && parent.expiresAt < ttl ? parent.expiresAt : ttl,
      },
      include: { subject: { select: { preferredName: true } } },
    });
    await this.log(
      tx,
      referrerId,
      parent ? 'referral.forwarded' : 'referral.created',
      r.id,
      requestId,
    );
    const link = referralLink(this.config.webBaseUrl, token);
    const message = referralMessage(me.preferredName, link);
    return {
      referral: this.toSent(r, null),
      link,
      message,
      whatsappUrl: `https://wa.me/?text=${encodeURIComponent(message)}`,
    };
  }

  /** The referrer (or a participant who asked for help) withdraws it; links stop working. */
  async revoke(userId: string, id: string, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.networkReferral.findFirst({ where: { id, referrerId: userId } });
      if (!r) throw notFound();
      if (r.status !== 'PENDING' && r.status !== 'EXPLORING') return;
      await this.matching.revokeReferralsAbout(tx, r.subjectId, { id: r.id });
      await this.log(tx, userId, 'referral.revoked', r.id, requestId);
    });
  }

  // ─── Participant asks a trusted matchmaker for help (PARTICIPANT_REQUESTED) ─

  async requestHelp(userId: string, dto: HelpRequestDto, requestId?: string) {
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `participant:${userId}`);
      const member = await tx.trustedCircleMember.findFirst({
        where: {
          id: dto.memberId,
          participantId: userId,
          status: 'ACTIVE',
          permission: 'TRUSTED_MATCHMAKER',
          participant: { participantProfile: { status: 'ACTIVE' } },
        },
      });
      if (!member) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'VALIDATION_FAILED',
          'Ask someone you have made a trusted matchmaker, once your profile is active.',
        );
      }
      const open = await tx.networkReferral.count({
        where: {
          kind: 'PARTICIPANT_REQUEST',
          subjectId: userId,
          recipientId: member.matchmakerId,
          status: 'EXPLORING',
        },
      });
      if (open) return;
      const r = await tx.networkReferral.create({
        data: {
          kind: 'PARTICIPANT_REQUEST',
          referrerId: userId,
          subjectId: userId,
          recipientId: member.matchmakerId,
          status: 'EXPLORING',
          noteEncrypted: dto.note?.trim() ? this.crypto.encrypt(dto.note.trim()) : null,
          expiresAt: new Date(Date.now() + this.config.matching.referralTtlDays * DAY),
        },
      });
      await this.notifications.record(tx, [member.matchmakerId], 'HELP_REQUESTED', r.id);
      await this.log(tx, userId, 'referral.help_requested', r.id, requestId);
    });
    return this.sent(userId);
  }

  // ─── Recipient (C) ────────────────────────────────────────────────────────

  private async byToken(db: Db, userId: string, token: string) {
    const r = await db.networkReferral.findUnique({
      where: { tokenHash: this.crypto.sha256(token) },
      include: { referrer: { select: { preferredName: true } } },
    });
    if (!r || r.status !== 'PENDING' || r.expiresAt <= new Date()) throw invalidLink();
    if (r.referrerId === userId) {
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'REFERRAL_SELF',
        'This is your own link — send it to the matchmaker you have in mind.',
      );
    }
    // Opened by the person it is about: indistinguishable from an invalid link.
    if (r.subjectId === userId) throw invalidLink();
    return r;
  }

  /** What the link shows before accepting: who sent it and their note. Nothing about the person. */
  async view(userId: string, token: string): Promise<ReferralReceived> {
    const r = await this.byToken(this.prisma, userId, token);
    return this.toReceived(r, r.referrer.preferredName, []);
  }

  async accept(userId: string, token: string, requestId?: string): Promise<ReferralReceived> {
    const id = await this.prisma.$transaction(async (tx) => {
      const r = await this.byToken(tx, userId, token);
      const { count } = await tx.networkReferral.updateMany({
        where: { id: r.id, status: 'PENDING' },
        data: {
          recipientId: userId,
          status: 'EXPLORING',
          respondedAt: new Date(),
          tokenHash: null,
        },
      });
      if (!count) throw invalidLink();
      await this.log(tx, userId, 'referral.accepted', r.id, requestId);
      return r.id;
    });
    return (await this.received(userId)).find((x) => x.id === id)!;
  }

  private async ownReceived(db: Db, userId: string, id: string) {
    await lockKey(db, `referral:${id}`);
    const r = await db.networkReferral.findFirst({ where: { id, recipientId: userId } });
    if (!r) throw notFound();
    if (r.status !== 'EXPLORING' || r.expiresAt <= new Date()) {
      throw new AppError(HttpStatus.CONFLICT, 'REFERRAL_INVALID', 'This referral has closed.');
    }
    return r;
  }

  async decline(userId: string, id: string, requestId?: string): Promise<ReferralReceived[]> {
    await this.prisma.$transaction(async (tx) => {
      await this.ownReceived(tx, userId, id);
      await tx.networkReferral.update({
        where: { id },
        data: { status: 'DECLINED', closedAt: new Date() },
      });
      await this.log(tx, userId, 'referral.declined', id, requestId);
    });
    return this.received(userId);
  }

  /** Pass it on once to another matchmaker (MULTI_PARTY_INTRODUCTION). */
  async forward(
    userId: string,
    id: string,
    dto: ForwardReferralDto,
    requestId?: string,
  ): Promise<ReferralCreated> {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.ownReceived(tx, userId, id);
      if (r.kind !== 'MATCHMAKER_REFERRAL' || r.ask !== 'MATCH' || (await this.chain(tx, r)).length >= MAX_CHAIN) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'VALIDATION_FAILED',
          'This referral cannot be passed on again.',
        );
      }
      await this.suggestions.enforceDailyLimit(tx, userId);
      return this.send(tx, userId, r.subjectId, r, dto.note, dto.circleId, requestId);
    });
  }

  /** Suggest someone from the recipient's own circle (CLAUDE.md §6.10 B step 4). */
  async suggest(
    userId: string,
    id: string,
    dto: SuggestFromReferralDto,
    requestId?: string,
  ): Promise<ReferralReceived[]> {
    const proposalId = await this.prisma.$transaction(async (tx) => {
      const r = await this.ownReceived(tx, userId, id);
      if (r.ask !== 'MATCH') throw new AppError(HttpStatus.CONFLICT, 'REFERRAL_INVALID', 'This ask isn’t for a match.');
      await this.suggestions.enforceDailyLimit(tx, userId);
      const person = await this.suggestions.resolve(tx, userId, dto.ref);
      const subject = { userId: r.subjectId, nominationId: null, name: '' };
      if (await this.suggestions.samePerson(tx, subject, person)) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'SAME_PERSON',
          'Choose someone other than the person referred to you.',
        );
      }
      const chain = await this.chain(tx, r);
      const request = r.kind === 'PARTICIPANT_REQUEST';
      const type: ProposalType = request
        ? 'PARTICIPANT_REQUESTED'
        : chain.length > 1
          ? 'MULTI_PARTY_INTRODUCTION'
          : 'NETWORK_REFERRAL';
      const facilitators: { userId: string; role: FacilitatorRole }[] = [];
      if (!request) {
        chain.forEach((c, i) =>
          facilitators.push({
            userId: c.referrerId,
            role: i === 0 ? 'INITIATOR' : 'REFERRING_MATCHMAKER',
          }),
        );
      }
      facilitators.push({ userId, role: 'FACILITATOR' });
      const p = await this.suggestions.createProposal(
        tx,
        {
          type,
          people: [
            { person: subject, addedById: request ? userId : chain[0]!.referrerId },
            { person, addedById: userId },
          ],
          facilitators: facilitators.filter(
            (f, i, all) => all.findIndex((x) => x.userId === f.userId) === i,
          ),
          note: dto.note,
          showNames: dto.showMyName ?? false,
          referralId: r.id,
        },
        userId,
        requestId,
      );
      const now = new Date();
      await tx.networkReferral.updateMany({
        where: { id: { in: chain.map((c) => c.id) }, status: { in: ['PENDING', 'EXPLORING'] } },
        data: { status: 'SUGGESTED', closedAt: now, tokenHash: null },
      });
      await this.log(tx, userId, 'referral.suggested', r.id, requestId);
      return p.id;
    });
    await this.matching.activate(proposalId);
    return this.received(userId);
  }

  /** The referral and its ancestors, root first. */
  private async chain(db: Db, r: NetworkReferral): Promise<NetworkReferral[]> {
    const out = [r];
    let cur = r;
    while (cur.parentId) {
      const parent = await db.networkReferral.findUnique({ where: { id: cur.parentId } });
      if (!parent) break;
      out.unshift(parent);
      cur = parent;
    }
    return out;
  }

  // ─── Lists ────────────────────────────────────────────────────────────────

  async sent(userId: string): Promise<ReferralSent[]> {
    const rows = await this.prisma.networkReferral.findMany({
      where: { referrerId: userId },
      include: {
        subject: { select: { preferredName: true } },
        recipient: { select: { preferredName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => this.toSent(r, r.recipient?.preferredName ?? null));
  }

  async received(userId: string): Promise<ReferralReceived[]> {
    const rows = await this.prisma.networkReferral.findMany({
      where: { recipientId: userId },
      include: { referrer: { select: { preferredName: true } }, circle: { select: { name: true, owner: { select: { preferredName: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const out: ReferralReceived[] = [];
    for (const r of rows) {
      let about: ReferralReceived['about'] = [];
      if (r.status === 'EXPLORING') {
        try {
          about = (await this.participants.disclosurePreview(r.subjectId)).anonymousPreview;
        } catch {
          about = [];
        }
      }
      out.push({ ...this.toReceived(r, r.referrer.preferredName, about), circleName: r.circle ? (r.circle.name ?? `${r.circle.owner.preferredName ?? FALLBACK_NAME}'s Singles Circle`) : null });
    }
    return out;
  }

  private toSent(
    r: NetworkReferral & { subject: { preferredName: string | null } },
    recipientName: string | null,
  ): ReferralSent {
    return {
      id: r.id,
      kind: r.kind,
      ask: r.ask,
      subjectName:
        r.kind === 'PARTICIPANT_REQUEST' ? 'You' : (r.subject.preferredName ?? FALLBACK_NAME),
      recipientName: r.status === 'PENDING' ? null : recipientName,
      status: referrerVisibleStatus(r.status),
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
    };
  }

  private toReceived(
    r: NetworkReferral,
    fromName: string | null,
    about: ReferralReceived['about'],
  ): ReferralReceived {
    return {
      id: r.id,
      kind: r.kind,
      fromName: fromName ?? FALLBACK_NAME,
      ask: r.ask,
      circleName: null,
      note: r.noteEncrypted ? this.crypto.decrypt(r.noteEncrypted) : null,
      about,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
    };
  }

  private async log(tx: Db, userId: string, action: string, id: string, requestId?: string) {
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId: userId,
        action,
        targetType: 'network_referral',
        targetId: id,
        requestId,
      },
      tx,
    );
  }
}
