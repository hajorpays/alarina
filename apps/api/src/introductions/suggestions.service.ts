import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { FacilitatorRole, ProposalType } from '@prisma/client';
import {
  facilitatorVisibleStatus,
  type SuggestablePerson,
  type SuggestionSummary,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { CheckInsService } from '../conversations/check-ins.service';
import { MatchingService } from '../matching/matching.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import type { CreateSuggestionDto } from './dto';

const DAY = 86_400_000;
const OTHER_CIRCLE = 'Someone from another circle';
const FALLBACK_NAME = 'A friend';

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const notOnList = () =>
  new AppError(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'VALIDATION_FAILED',
    'Choose people from your list of friends.',
  );

/** A person a matchmaker may put forward, resolved from their own opaque reference. */
export interface ResolvedPerson {
  userId: string | null;
  nominationId: string | null;
  name: string;
}

export interface ProposalSpec {
  type: ProposalType;
  /** Each person and the matchmaker who put them forward. */
  people: { person: ResolvedPerson; addedById: string }[];
  facilitators: { userId: string; role: FacilitatorRole }[];
  note?: string;
  showNames: boolean;
  referralId?: string;
}

/**
 * Matchmaker side of introductions (CLAUDE.md §6.10 A, H). A matchmaker may put forward only
 * people who trust them to suggest introductions, or their own nominees. A suggestion is a QUEUED
 * proposal — never a participant account or consent — and its matchmakers only ever see
 * "in progress" or "closed".
 */
@Injectable()
export class SuggestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly matching: MatchingService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly checkIns: CheckInsService,
  ) {}

  /**
   * People the caller may suggest: active members of their own circle (ADR 0031), trust grants
   * (MATCHMAKER and above) and their own nominees.
   */
  async people(matchmakerId: string): Promise<SuggestablePerson[]> {
    const [circle, trust, noms] = await Promise.all([
      this.prisma.circleMember.findMany({
        // A profile shown before its owner joined (ADR 0055) is listed as the invite it came from.
        where: { status: 'ACTIVE', circle: { ownerId: matchmakerId }, user: { hostedAt: null } },
        include: { user: { select: { preferredName: true } }, circle: { select: { name: true, owner: { select: { preferredName: true } } } } },
        orderBy: { joinedAt: 'desc' },
      }),
      this.prisma.trustedCircleMember.findMany({
        where: {
          matchmakerId,
          status: 'ACTIVE',
          permission: { in: ['MATCHMAKER', 'TRUSTED_MATCHMAKER'] },
        },
        include: { participant: { select: { preferredName: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.nomination.findMany({
        where: {
          nominatorId: matchmakerId,
          redactedAt: null,
          // A friend set-up loses its name on a "no" (ADR 0055), so none are listed until they join.
          draft: { is: null },
          // Declined nominees stay listed, so the list never reveals a decline (ADR 0005).
          invitation: { status: { in: ['PENDING', 'ACCEPTED', 'DECLINED'] } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    // Someone in two of your circles is listed once (ADR 0033).
    const inCircle = new Set<string>();
    const once = circle.filter((m) => !inCircle.has(m.userId) && !!inCircle.add(m.userId));
    return [
      ...once.map((m) => ({
        ref: `circle:${m.id}`,
        name: m.user.preferredName ?? FALLBACK_NAME,
        via: 'CIRCLE' as const,
        userId: m.userId,
        circleName: m.circle.name ?? `${m.circle.owner.preferredName ?? FALLBACK_NAME}'s Singles Circle`,
      })),
      ...trust.filter((t) => !inCircle.has(t.participantId)).map((t) => ({
        ref: `trust:${t.id}`,
        name: t.participant.preferredName ?? FALLBACK_NAME,
        via: 'TRUSTED_CIRCLE' as const,
        userId: t.participantId,
      })),
      ...noms.map((n) => ({
        ref: `nomination:${n.id}`,
        name: n.nomineeNameEncrypted ? this.crypto.decrypt(n.nomineeNameEncrypted) : FALLBACK_NAME,
        via: 'NOMINATION' as const,
      })),
    ];
  }

  /**
   * Which of the caller's people can't be paired with `ref`. Only people already on the app
   * (circle members and trust grants) are checked; nominees never are, since a result would show
   * whether they joined. The caller learns "not a fit", never why.
   */
  async misfits(matchmakerId: string, ref: string): Promise<string[]> {
    if (!ref.startsWith('circle:') && !ref.startsWith('trust:')) return [];
    const me = await this.resolve(this.prisma, matchmakerId, ref);
    const people = (await this.people(matchmakerId)).filter((p) => p.userId && p.ref !== ref);
    const out: string[] = [];
    for (const p of people) if (!(await this.matching.pairFit(this.prisma, me.userId!, p.userId!))) out.push(p.ref);
    return out;
  }

  /** Resolves one of the caller's own references; anything else is "not on your list". */
  async resolve(db: Db, matchmakerId: string, ref: string): Promise<ResolvedPerson> {
    const [kind, id] = ref.split(':') as [string, string];
    if (kind === 'circle') {
      const m = await db.circleMember.findFirst({
        where: { id, status: 'ACTIVE', circle: { ownerId: matchmakerId } },
        include: { user: { select: { preferredName: true, hostedAt: true } } },
      });
      if (!m) throw notOnList();
      if (m.user.hostedAt) {
        throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'NOT_JOINED', 'Only people already in your circle can be matched.');
      }
      return { userId: m.userId, nominationId: null, name: m.user.preferredName ?? FALLBACK_NAME };
    }
    if (kind === 'trust') {
      const t = await db.trustedCircleMember.findFirst({
        where: {
          id,
          matchmakerId,
          status: 'ACTIVE',
          permission: { in: ['MATCHMAKER', 'TRUSTED_MATCHMAKER'] },
        },
        include: { participant: { select: { preferredName: true } } },
      });
      if (!t) throw notOnList();
      return {
        userId: t.participantId,
        nominationId: null,
        name: t.participant.preferredName ?? FALLBACK_NAME,
      };
    }
    const n = await db.nomination.findFirst({
      where: {
        id,
        nominatorId: matchmakerId,
        redactedAt: null,
        invitation: { status: { in: ['PENDING', 'ACCEPTED', 'DECLINED'] } },
      },
    });
    if (!n) throw notOnList();
    return {
      userId: null,
      nominationId: n.id,
      name: n.nomineeNameEncrypted ? this.crypto.decrypt(n.nomineeNameEncrypted) : FALLBACK_NAME,
    };
  }

  /** Same person twice (directly, or a nominee who has since joined under a trust grant). */
  async samePerson(db: Db, a: ResolvedPerson, b: ResolvedPerson): Promise<boolean> {
    const userOf = async (p: ResolvedPerson) => {
      if (p.userId) return p.userId;
      const inv = await db.invitation.findUnique({ where: { nominationId: p.nominationId! } });
      return inv?.status === 'ACCEPTED' ? inv.acceptedUserId : null;
    };
    if (a.nominationId && a.nominationId === b.nominationId) return true;
    const [ua, ub] = await Promise.all([userOf(a), userOf(b)]);
    return Boolean(ua && ua === ub);
  }

  async enforceDailyLimit(db: Db, matchmakerId: string) {
    await lockKey(db, `suggestions:${matchmakerId}`);
    const since = new Date(Date.now() - DAY);
    const [suggested, referred] = await Promise.all([
      db.introductionFacilitator.count({
        where: {
          userId: matchmakerId,
          role: { in: ['INITIATOR', 'FACILITATOR'] },
          createdAt: { gt: since },
        },
      }),
      db.networkReferral.count({ where: { referrerId: matchmakerId, createdAt: { gt: since } } }),
    ]);
    if (suggested + referred >= this.config.matching.suggestionsPerDay) {
      throw new AppError(
        HttpStatus.TOO_MANY_REQUESTS,
        'SUGGESTION_LIMIT',
        "You've made several suggestions today. Please try again tomorrow.",
      );
    }
  }

  /** Creates a QUEUED proposal with its provenance. Activation happens separately. */
  async createProposal(tx: Db, spec: ProposalSpec, actorId: string, requestId?: string) {
    const proposal = await tx.introductionProposal.create({
      data: {
        type: spec.type,
        status: 'QUEUED',
        noteEncrypted: spec.note?.trim() ? this.crypto.encrypt(spec.note.trim()) : null,
        initiatorNamed: spec.showNames,
        referralId: spec.referralId,
        expiresAt: new Date(Date.now() + this.config.matching.queueDays * DAY),
        parties: {
          create: spec.people.map(({ person, addedById }) => ({
            userId: person.userId,
            nominationId: person.nominationId,
            addedById,
          })),
        },
        facilitators: { create: spec.facilitators },
      },
    });
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId: actorId,
        action: 'introduction.suggested',
        targetType: 'introduction',
        targetId: proposal.id,
        metadata: { type: spec.type, facilitators: spec.facilitators.length },
        requestId,
      },
      tx,
    );
    return proposal;
  }

  /** "Suggest two friends for an introduction" (CLAUDE.md §6.10 A). */
  async create(
    matchmakerId: string,
    dto: CreateSuggestionDto,
    requestId?: string,
  ): Promise<SuggestionSummary> {
    // Only people already on the app can be matched (ADR 0043). Someone you invited is refused
    // whatever their invitation says, so the answer never shows whether they joined.
    if (dto.people.some((r) => r.startsWith('nomination:'))) {
      throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'NOT_JOINED', 'Only people already in your circle can be matched.');
    }
    const id = await this.prisma.$transaction(async (tx) => {
      await this.enforceDailyLimit(tx, matchmakerId);
      const [a, b] = await Promise.all(dto.people.map((r) => this.resolve(tx, matchmakerId, r)));
      if (await this.samePerson(tx, a!, b!)) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'SAME_PERSON',
          'Choose two different people.',
        );
      }
      // Two people already on the app who could never be put forward to each other (who each is
      // looking for, genotype, and the other hard rules). Never says which rule.
      if (a!.userId && b!.userId && !(await this.matching.pairFit(tx, a!.userId, b!.userId))) {
        throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'NOT_A_FIT', 'These two can’t be matched. Try someone else.');
      }
      const p = await this.createProposal(
        tx,
        {
          type: 'DIRECT_INTRODUCTION',
          people: [
            { person: a!, addedById: matchmakerId },
            { person: b!, addedById: matchmakerId },
          ],
          facilitators: [{ userId: matchmakerId, role: 'INITIATOR' }],
          note: dto.note,
          showNames: dto.showMyName ?? false,
        },
        matchmakerId,
        requestId,
      );
      return p.id;
    });
    // Ask straight away; if either person isn't ready it waits (quietly) for the next run.
    await this.matching.activate(id);
    return (await this.list(matchmakerId)).find((s) => s.id === id)!;
  }

  /** Suggestions the caller took part in, with only the names they already know. */
  async list(matchmakerId: string): Promise<SuggestionSummary[]> {
    const rows = await this.prisma.introductionFacilitator.findMany({
      where: { userId: matchmakerId },
      include: {
        proposal: {
          include: {
            parties: {
              include: {
                user: { select: { preferredName: true } },
                nomination: { select: { nomineeNameEncrypted: true, nominatorId: true } },
              },
              orderBy: { id: 'asc' },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    // Same for every outcome: a past suggestion you started can be checked in on (ADR 0043).
    const canCheckIn = rows.filter((r) => r.role === 'INITIATOR' && facilitatorVisibleStatus(r.proposal.status) === 'CLOSED').map((r) => r.proposal.id);
    const checkIns = await this.checkIns.stateFor(matchmakerId, canCheckIn);
    return rows.map(({ proposal: p, role }) => ({
      id: p.id,
      type: p.type,
      role,
      people: p.parties.map((party) => {
        if (party.addedById !== matchmakerId) return OTHER_CIRCLE;
        if (
          party.nomination?.nominatorId === matchmakerId &&
          party.nomination.nomineeNameEncrypted
        ) {
          return this.crypto.decrypt(party.nomination.nomineeNameEncrypted);
        }
        return party.user?.preferredName ?? FALLBACK_NAME;
      }) as [string, string],
      status: facilitatorVisibleStatus(p.status),
      createdAt: p.createdAt.toISOString(),
      checkIn: checkIns.get(p.id) ?? null,
    }));
  }

  /** The initiator may withdraw a suggestion that has not concluded. */
  async withdraw(matchmakerId: string, id: string, requestId?: string): Promise<SuggestionSummary> {
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `proposal:${id}`);
      const p = await tx.introductionProposal.findFirst({
        where: { id, facilitators: { some: { userId: matchmakerId, role: 'INITIATOR' } } },
      });
      if (!p) throw notFound();
      if (p.status !== 'QUEUED' && p.status !== 'AWAITING_RESPONSES') return;
      await tx.introductionProposal.update({
        where: { id },
        data: { status: 'WITHDRAWN', closedAt: new Date() },
      });
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: matchmakerId,
          action: 'introduction.withdrawn_by_initiator',
          targetType: 'introduction',
          targetId: id,
          requestId,
        },
        tx,
      );
    });
    return (await this.list(matchmakerId)).find((s) => s.id === id)!;
  }
}
