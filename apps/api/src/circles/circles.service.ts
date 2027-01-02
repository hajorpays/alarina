import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { HAS_FACE } from '../common/face';
import type { CircleVisibility, CircleVouch, EntryRequirement, NigerianState, Prisma, VisitorPassMode } from '@prisma/client';
import {
  ageOn,
  band,
  parseLikeTarget,
  PROFILE_PROMPTS,
  type ProfilePromptKey,
  type LikeTarget,
  checkEligibility,
  INTENTION_SHORT,
  INTERESTS,
  locationLabel,
  NEWCOMER_DAYS,
  DISCOVER_PHOTOS,
  REQUIREMENT_LABELS,
  pairKey,
  vouchLine,
  CIRCLE_COVERS,
  CIRCLE_OPENS_AT,
  type CircleCoverKey,
  type City,
  type DirectoryEntry,
  type BestFit,
  type RemoveReason,
  type DiscoverView,
  type FriendCircle,
  type FriendView,
  PASS_ASK_WAIT_DAYS,
  UNDO_NOT_NOW_HOURS,
  type IncomingInterest,
  type LikesSummary,
  type InterestResult,
  type BringInCandidate,
  type RequirementCheck,
  type VisitView,
  VISITOR_PASS_HOURS,
  type Interest as InterestKey,
  type MembershipView,
  type MyCircleView,
  type OwnedCircleSummary,
  type ActivitySettings,
  type PersonCard,
  PASS_OFFER_DAYS,
  PASS_OFFER_OPEN_DAYS,
  type IncomingPassOffer,
  type CircleMemberEntry,
  type CircleMemberState,
  type CirclePeopleView,
  confirmsComplete,
  sortConfirms,
  workLine,
  type VouchConfirm,
} from '@alarina/shared';
import { vouchIncomplete } from '../recommendations/vouch-confirms';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { AppError, type ErrorCode } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { ConsentService } from '../consent/consent.service';
import { closeEmptyCircles, MIN_FRIENDS_TO_START } from './empty-circles';
import { activeSisters, ownerSisterView } from './sister-links';
import { ConversationsService } from '../conversations/conversations.service';
import { CryptoService } from '../crypto/crypto.service';
import { befriend, FriendsService } from '../friends/friends.service';
import { RecommendersService } from '../recommenders/recommenders.service';
import { AudienceService } from '../plus/audience.service';
import { LaunchService } from '../operations/launch.service';
import { PlusStatsService } from '../plus/plus-stats.service';
import { PlusService } from '../plus/plus.service';
import { blurredTeaser } from '../plus/teaser-image';
import { MatchingService } from '../matching/matching.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { cleanMessage as cleanText } from '../conversations/conversations.service';

/** A like on something specific, as sent (ADR 0046). */
export type Like = { target?: string; comment?: string };

const DAY = 86_400_000;
const SPOTLIGHT_OFFER_DAYS = 3;
/** How long a sent Spotlight runs. One member at a time: the next can start when it ends. */
const SPOTLIGHT_RUN_DAYS = 7;
/** A Spotlight still in play: offered and waiting for a yes, or sent and still running. */
const liveSpotlight = (now: Date) => ({
  OR: [
    { status: 'PROPOSED' as const, expiresAt: { gt: now } },
    { status: 'SENT' as const, sentAt: { gt: new Date(now.getTime() - SPOTLIGHT_RUN_DAYS * DAY) } },
  ],
});
/** When a live Spotlight stops being live. */
const spotlightEnds = (s: { status: string; expiresAt: Date; sentAt: Date | null }) =>
  s.status === 'SENT' && s.sentAt ? new Date(s.sentAt.getTime() + SPOTLIGHT_RUN_DAYS * DAY) : s.expiresAt;
/** Someone who said no to joining a circle isn't asked again for this long. */
const REINVITE_AFTER_DECLINE_DAYS = 90;
/** Open "bring in" asks one member can have at a time. */
const MAX_OPEN_BRING_INS = 10;
/** One visitor pass per person per circle in this many days. */
const VISIT_AGAIN_DAYS = 30;
/** How many circles one coordinator can run (ADR 0033). */
const MAX_OWNED_CIRCLES = 5;
/** Join requests waiting at once, per person. */
const MAX_OPEN_JOIN_REQUESTS = 5;

/** Automatic visitor passes one circle gives out per day. */
const AUTO_VISITS_PER_DAY = 10;
const DISCOVER_PAGE = 20;
/** Plus (ADR 0065): a "Not now" older than this may come back once, as a second look. */
const SECOND_LOOK_AFTER_DAYS = 30;
/** Second looks served per Discover visit, at most. */
const SECOND_LOOKS_PER_VISIT = 2;
/** How an open single's card says where they came from (ADR 0034). */
const OPEN_LABEL = 'Open on MyAlárinà';
const FALLBACK_NAME = 'A friend';

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const conflict = (code: ErrorCode, message: string) => new AppError(HttpStatus.CONFLICT, code, message);

/**
 * A pass ask the member still sees as "Asked": waiting for the recommender, or made in the last
 * few days. A "Not now" closes it without changing what the member sees (ADR 0031).
 */
function askShown(m: { passAskedAt: Date | null; passAskOpen: boolean }, now: Date): string | null {
  if (!m.passAskedAt) return null;
  return m.passAskOpen || now.getTime() - m.passAskedAt.getTime() < PASS_ASK_WAIT_DAYS * 86_400_000 ? m.passAskedAt.toISOString() : null;
}
/** A stable reorder: people with Plus first, everyone else after, each keeping their order. */
function plusFirst<T>(rows: T[], idOf: (row: T) => string, plus: Set<string>): T[] {
  return [...rows.filter((r) => plus.has(idOf(r))), ...rows.filter((r) => !plus.has(idOf(r)))];
}
const invalid = (message: string) =>
  new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', message);

/** The person behind a card, with the circle it came from. */
interface Source {
  userId: string;
  /** null: an open single (ADR 0034). */
  circleId: string | null;
  vouch: CircleVouch | null;
  ownerName: string;
  newcomer?: boolean;
}

/** Joined in the last NEWCOMER_DAYS and didn't ask for a quiet entrance. */
function isNewcomer(m: { joinedAt: Date | null; quietEntrance: boolean }, now: Date): boolean {
  return !!m.joinedAt && !m.quietEntrance && now.getTime() - m.joinedAt.getTime() < NEWCOMER_DAYS * DAY;
}

/**
 * Circles (ADR 0031). A recommender owns one circle; friends ask to join and the recommender
 * decides. Members choose whether to be shown to friends the recommender gives a pass, and
 * whether to receive Spotlights. "Interested" goes to the other person; only when both say yes
 * does an introduction (CIRCLE_MATCH) and a conversation open. A "Not now" is never revealed.
 *
 * Every rule is enforced here from the session's user id: no route takes another person's
 * permission, and matching rules (age, intentions, pairings, deal-breakers, blocks) always apply.
 */
/** A circle without its own name is "<coordinator>'s Singles Circle" (ADR 0032). */
function nameOf(c: { name: string | null }, ownerName: string | null): string {
  return c.name ?? `${ownerName ?? FALLBACK_NAME}'s Singles Circle`;
}

/** Only known cover keys leave the server (an old or unknown value reads as none). */
function coverOf(v: string | null): CircleCoverKey | null {
  return v && v in CIRCLE_COVERS ? (v as CircleCoverKey) : null;
}

@Injectable()
export class CirclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly consent: ConsentService,
    private readonly matching: MatchingService,
    private readonly conversations: ConversationsService,
    private readonly notifications: NotificationsService,
    private readonly friendships: FriendsService,
    private readonly recommenders: RecommendersService,
    private readonly plus: PlusService,
    private readonly audience: AudienceService,
    private readonly plusStats: PlusStatsService,
    private readonly launch: LaunchService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get rules() {
    return this.config.circles;
  }

  // ─── The recommender's own circle ─────────────────────────────────────────

  async upsertMine(
    ownerId: string,
    dto: {
      name?: string | null;
      bio?: string | null;
      listed?: boolean;
      membersBrowse?: boolean;
      state?: NigerianState | null;
      cover?: CircleCoverKey | null;
      visibility?: CircleVisibility;
      visitorPasses?: VisitorPassMode;
      requirements?: EntryRequirement[];
      members?: { userId: string; vouch: CircleVouch; confirms?: VouchConfirm[] }[];
    },
    requestId?: string,
    circleId?: string,
    fresh = false,
  ): Promise<MyCircleView> {
    let id: string | undefined = circleId;
    await this.prisma.$transaction(async (tx) => {
      const me = await tx.user.findUniqueOrThrow({ where: { id: ownerId }, select: { preferredName: true } });
      if (!me.preferredName) {
        throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'NAME_REQUIRED', 'Add the name your friends know you by first.');
      }
      const clean = (v: string | null | undefined) => (v == null ? v : v.replace(/\s+/g, ' ').trim() || null);
      const name = clean(dto.name);
      const existing = fresh ? null : await this.ownedCircle(tx, ownerId, circleId);
      if (circleId && !existing) throw notFound();
      // ADR 0064: starting a circle, or putting people in one, is for approved recommenders. While
      // the application is pending you can set it up; the invites wait for approval.
      if (!existing || dto.members?.length) await this.recommenders.assertCanVouch(tx, ownerId, { orPending: true });
      const approved = await this.recommenders.isApproved(tx, ownerId);
      if (fresh && (await tx.circle.count({ where: { ownerId } })) >= MAX_OWNED_CIRCLES) {
        throw conflict('TOO_MANY_CIRCLES', `You can run up to ${MAX_OWNED_CIRCLES} circles.`);
      }
      if (existing) {
        id = existing.id;
        await tx.circle.update({
          where: { id: existing.id },
          data: {
            // An empty name goes back to the default, which follows your name.
            ...(dto.name !== undefined ? { name: name ?? null } : {}),
            ...(dto.bio !== undefined ? { bio: clean(dto.bio) } : {}),
            ...this.visibilityFields(dto),
            ...(dto.membersBrowse !== undefined ? { membersBrowse: dto.membersBrowse } : {}),
            ...(dto.visitorPasses !== undefined ? { visitorPasses: dto.visitorPasses } : {}),
            ...(dto.requirements !== undefined ? { requirements: [...new Set(dto.requirements)] } : {}),
            ...(dto.state !== undefined ? { state: dto.state } : {}),
            ...(dto.cover !== undefined ? { cover: dto.cover } : {}),
          },
        });
      } else {
        // A circle never starts empty (ADR 0036): at least two friends, who each say yes themselves.
        const picks = [...new Map((dto.members ?? []).filter((m) => m.userId !== ownerId).map((m) => [m.userId, m])).values()];
        const friends = new Set(await this.friendIds(tx, ownerId));
        if (picks.length < MIN_FRIENDS_TO_START || picks.some((m) => !friends.has(m.userId))) {
          throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'FRIENDS_REQUIRED', `Pick at least ${MIN_FRIENDS_TO_START} friends to start a circle.`);
        }
        // Running a circle makes you a matchmaker (refer friends on, suggest introductions).
        await tx.userRole.upsert({
          where: { userId_role: { userId: ownerId, role: 'MATCHMAKER' } },
          update: {},
          create: { userId: ownerId, role: 'MATCHMAKER' },
        });
        const created = await tx.circle.create({
          data: {
            ownerId,
            name: name ?? null,
            bio: clean(dto.bio) ?? null,
            ...this.visibilityFields({ visibility: dto.visibility, listed: dto.listed ?? false }),
            membersBrowse: dto.membersBrowse ?? true,
            visitorPasses: dto.visitorPasses ?? 'AUTO',
            requirements: [...new Set(dto.requirements ?? [])],
            state: dto.state ?? null,
            cover: dto.cover ?? null,
          },
        });
        id = created.id;
        const invitedAt = new Date();
        for (const m of picks) {
          const confirms = sortConfirms(m.confirms ?? []);
          if (confirms.length && !confirmsComplete(confirms)) throw vouchIncomplete();
          const row = await tx.circleMember.create({
            data: { circleId: created.id, userId: m.userId, status: 'INVITED', vouch: m.vouch, confirms, invitedAt },
          });
          if (approved) await this.notifications.record(tx, [m.userId], 'CIRCLE_UPDATE', row.id);
          await this.log(tx, ownerId, 'circle.member_invited', row.id, requestId);
        }
      }
      await this.log(tx, ownerId, existing ? 'circle.updated' : 'circle.created', id ?? ownerId, requestId);
    });
    return (await this.mine(ownerId, id))!;
  }

  /** Your circle view after acting on something in it (a member, a pass, a visit request). */
  private async mineOf(ownerId: string, ref: { memberId?: string; passId?: string; visitId?: string }): Promise<MyCircleView> {
    const row = ref.memberId
      ? await this.prisma.circleMember.findUnique({ where: { id: ref.memberId }, select: { circleId: true } })
      : ref.passId
        ? await this.prisma.circlePass.findUnique({ where: { id: ref.passId }, select: { circleId: true } })
        : await this.prisma.circleVisitRequest.findUnique({ where: { id: ref.visitId! }, select: { circleId: true } });
    return (await this.mine(ownerId, row?.circleId))!;
  }

  /** One of your circles: the one asked for, or your first. */
  private ownedCircle(db: Db, ownerId: string, circleId?: string) {
    return db.circle.findFirst({ where: { ownerId, ...(circleId ? { id: circleId } : {}) }, orderBy: { createdAt: 'asc' } });
  }

  /** Every circle you coordinate, with what's waiting in each (ADR 0033). */
  async owned(ownerId: string): Promise<OwnedCircleSummary[]> {
    const circles = await this.prisma.circle.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'asc' },
      include: {
        owner: { select: { preferredName: true } },
        _count: {
          select: {
            members: { where: { status: 'ACTIVE' } },
            visitRequests: { where: { status: 'PENDING' } },
          },
        },
        members: { where: { status: 'REQUESTED' }, select: { id: true } },
      },
    });
    return circles.map((c) => ({
      id: c.id,
      name: nameOf(c, c.owner.preferredName),
      custom: !!c.name,
      cover: coverOf(c.cover),
      visibility: c.visibility,
      members: c._count.members,
      open: c._count.members >= CIRCLE_OPENS_AT,
      waiting: c.members.length + c._count.visitRequests,
    }));
  }

  async mine(ownerId: string, circleId?: string, now = new Date()): Promise<MyCircleView | null> {
    const circle = await this.prisma.circle.findFirst({
      where: { ownerId, ...(circleId ? { id: circleId } : {}) },
      orderBy: { createdAt: 'asc' },
      include: {
        members: {
          where: { status: { in: ['ACTIVE', 'REQUESTED'] } },
          include: {
            user: {
              select: {
                preferredName: true,
                participantProfile: { select: { _count: { select: { photos: true } } } },
              },
            },
            broughtBy: { select: { preferredName: true } },
          },
          orderBy: { requestedAt: 'desc' },
        },
        passes: { where: { revokedAt: null, expiresAt: { gt: now } }, include: { seeker: { select: { preferredName: true } } } },
        spotlights: { where: liveSpotlight(now) },
        visitRequests: { where: { status: 'PENDING' }, include: { seeker: { select: { preferredName: true } } }, orderBy: { createdAt: 'desc' } },
        passOffers: { where: { status: { not: 'WITHDRAWN' }, expiresAt: { gt: now } }, include: { friend: { select: { preferredName: true } } }, orderBy: { createdAt: 'desc' } },
        passLinks: { where: { usedAt: null, revokedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!circle) return null;
    const requested = circle.members.filter((m) => m.status === 'REQUESTED').map((m) => m.userId);
    const checks = await this.checksFor(this.prisma, [...requested, ...circle.visitRequests.map((v) => v.seekerId)], circle, now);
    const visitorCards = new Map(
      (await this.cards(circle.visitRequests.map((v) => ({ userId: v.seekerId, vouch: null, ownerName: '', circleId: circle.id })), now)).map((card) => [
        card.userId,
        { ...card, vouch: '' },
      ]),
    );
    // Nobody without a photo is listed, even to their coordinator (ADR 0069).
    const hasFace = (m: (typeof circle.members)[number]) => (m.user.participantProfile?._count.photos ?? 0) > 0;
    const active = circle.members.filter((m) => m.status === 'ACTIVE' && hasFace(m));
    {
      // Pass asks from Plus members come first among the asks (ADR 0065 §2.7); everyone else keeps
      // their place, and nothing in the view says why.
      const asks = active.filter((m) => m.passAskOpen);
      const ordered = plusFirst(asks, (m) => m.userId, await this.plus.withPlus(asks.map((m) => m.userId), now));
      let k = 0;
      active.forEach((m, i) => {
        if (m.passAskOpen) active[i] = ordered[k++]!;
      });
    }
    const ready = await this.matching.ready(this.prisma, now, active.map((m) => m.userId));
    const seekerSpotlights = await this.prisma.spotlight.findMany({
      where: { seekerId: { in: active.map((m) => m.userId) }, ...liveSpotlight(now) },
    });
    // One member in the Spotlight at a time: the next one can start when this one ends.
    const circleBusy = circle.spotlights[0];
    const nextSpotlightAt = circleBusy ? spotlightEnds(circleBusy) : null;
    const matches = await this.prisma.interest.count({ where: { circleId: circle.id, proposalId: { not: null } } });
    const photos = (m: (typeof circle.members)[number]) => m.user.participantProfile?._count.photos ?? 0;
    // Applicants shared their card with the recommender when they applied.
    const applicants = new Map(
      (
        await this.cards(
          circle.members
            .filter((m) => m.status === 'REQUESTED')
            .map((m) => ({ userId: m.userId, vouch: null, ownerName: '', circleId: circle.id })),
          now,
        )
      ).map((card) => [card.userId, { ...card, vouch: '' }]),
    );

    // Joining a circle shares your card and photos with its coordinator (ADR 0031).
    const memberCards = new Map(
      (await this.cards(active.map((m) => ({ userId: m.userId, vouch: m.vouch, ownerName: 'you', circleId: circle.id })), now)).map((card) => [
        card.userId,
        { ...card, vouch: card.vouch.startsWith('In ') ? 'In your circle' : card.vouch },
      ]),
    );

    return {
      circle: { id: circle.id, name: circle.name, bio: circle.bio, listed: circle.listed, state: circle.state, cover: coverOf(circle.cover), membersBrowse: circle.membersBrowse, visibility: circle.visibility, visitorPasses: circle.visitorPasses, requirements: circle.requirements },
      members: active.map((m) => {
        const pass = circle.passes.find((p) => p.seekerId === m.userId);
        const own = seekerSpotlights.filter((s) => s.seekerId === m.userId);
        const until = [...own.map(spotlightEnds), nextSpotlightAt]
          .filter((d): d is Date => !!d && d > now)
          .sort((a, b) => b.getTime() - a.getTime())[0];
        return {
          memberId: m.id,
          userId: m.userId,
          name: m.user.preferredName ?? FALLBACK_NAME,
          vouch: m.vouch,
          shown: m.showInCircle,
          spotlightOptIn: m.spotlightOptIn,
          ready: ready.has(m.userId),
          photoCount: photos(m),
          joinedAt: (m.joinedAt ?? m.requestedAt).toISOString(),
          pass: pass ? { id: pass.id, expiresAt: pass.expiresAt.toISOString() } : null,
          spotlightAvailableAt: until?.toISOString() ?? null,
          spotlightPending: own.some((s) => s.status === 'PROPOSED' && s.circleId === circle.id),
          spotlight: (() => {
            const s = own.find((x) => x.circleId === circle.id && (x.status === 'PROPOSED' || x.status === 'SENT'));
            return s ? { id: s.id, status: s.status as 'PROPOSED' | 'SENT' } : null;
          })(),
          passAsked: m.passAskOpen && !pass,
          person: memberCards.get(m.userId) ?? null,
        };
      }),
      requests: circle.members
        .filter((m) => m.status === 'REQUESTED' && hasFace(m))
        .map((m) => ({
          memberId: m.id,
          userId: m.userId,
          name: m.user.preferredName ?? FALLBACK_NAME,
          note: m.noteEncrypted ? this.crypto.decrypt(m.noteEncrypted) : null,
          requestedAt: m.requestedAt.toISOString(),
          photoCount: photos(m),
          relation: m.relation,
          mutualFriend: m.mutualFriend,
          person: applicants.get(m.userId) ?? null,
          broughtBy: m.broughtById ? (m.broughtBy?.preferredName ?? FALLBACK_NAME) : null,
          checks: checks.get(m.userId) ?? [],
        })),
      // Plus members' asks first (ADR 0065 §2.7), with nothing that says so; newest first otherwise.
      visitRequests: plusFirst(circle.visitRequests, (v) => v.seekerId, await this.plus.withPlus(circle.visitRequests.map((v) => v.seekerId), now)).map((v) => ({
        id: v.id,
        userId: v.seekerId,
        name: v.seeker.preferredName ?? FALLBACK_NAME,
        createdAt: v.createdAt.toISOString(),
        checks: checks.get(v.seekerId) ?? [],
        person: visitorCards.get(v.seekerId) ?? null,
      })),
      // A pass from an offer is never listed: it would say the friend said yes (ADR 0049).
      visitors: circle.passes
        .filter((p) => p.visitor && !p.fromOffer)
        .map((p) => ({ passId: p.id, userId: p.seekerId, name: p.seeker.preferredName ?? FALLBACK_NAME, expiresAt: p.expiresAt.toISOString() })),
      matchesBand: band(matches),
      nextSpotlightAt: nextSpotlightAt && nextSpotlightAt > now ? nextSpotlightAt.toISOString() : null,
      // Always just "Offered" while it stands: never whether they said yes or no.
      passOffers: circle.passOffers.map((o) => ({ id: o.id, userId: o.friendId, name: o.friend.preferredName ?? FALLBACK_NAME, days: o.days, offeredAt: o.createdAt.toISOString() })),
      passLinks: circle.passLinks.map((l) => ({ id: l.id, days: l.days, createdAt: l.createdAt.toISOString(), expiresAt: l.expiresAt.toISOString() })),
      sister: await ownerSisterView(this.prisma, circle.id, now),
    };
  }

  // ─── Passes for friends outside the circle (ADR 0049) ─────────────────────

  /**
   * Offer a friend who isn't in your circle a pass for 1, 3 or 7 days. It starts only when they say
   * yes. Whether they can (single, set up) is never revealed: the offer is kept either way and you
   * see "Offered" whatever happens.
   */
  async offerPass(ownerId: string, circleId: string, friendId: string, days: number, requestId?: string): Promise<MyCircleView> {
    if (!(PASS_OFFER_DAYS as readonly number[]).includes(days)) throw new AppError(400, 'VALIDATION_FAILED', 'Choose 1, 3 or 7 days.');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const circle = await this.ownedCircle(tx, ownerId, circleId);
      if (!circle || circle.id !== circleId) throw notFound();
      if (friendId === ownerId || !(await this.areFriends(tx, ownerId, friendId))) throw notFound();
      if (await this.matching.isBlocked(tx, ownerId, friendId)) throw notFound();
      const member = await tx.circleMember.findUnique({ where: { circleId_userId: { circleId, userId: friendId } } });
      if (member?.status === 'ACTIVE') throw conflict('ALREADY_MEMBER', 'They’re already in this circle, so they see everyone here.');
      await lockKey(tx, `pass-offer:${circleId}:${friendId}`);
      const expiresAt = new Date(now.getTime() + PASS_OFFER_OPEN_DAYS * DAY);
      const open = await tx.circlePassOffer.findFirst({ where: { circleId, friendId, status: { in: ['PENDING', 'DECLINED', 'ACCEPTED'] }, expiresAt: { gt: now } } });
      if (open) throw conflict('ALREADY_OFFERED', 'You’ve already offered them a pass. Withdraw it to offer a different one.');
      const row = await tx.circlePassOffer.create({ data: { circleId, friendId, days, expiresAt } });
      await this.notifications.record(tx, [friendId], 'CIRCLE_UPDATE', row.id);
      await this.log(tx, ownerId, 'circle.pass_offered', row.id, requestId, { days });
    });
    return (await this.mine(ownerId, circleId))!;
  }

  /** Take an offer back (the app asks first). If they'd said yes, their pass ends too. */
  async withdrawPassOffer(ownerId: string, offerId: string, requestId?: string): Promise<MyCircleView> {
    const now = new Date();
    const circleId = await this.prisma.$transaction(async (tx) => {
      const o = await tx.circlePassOffer.findFirst({ where: { id: offerId, status: { not: 'WITHDRAWN' }, circle: { ownerId } } });
      if (!o) throw notFound();
      await tx.circlePassOffer.update({ where: { id: o.id }, data: { status: 'WITHDRAWN' } });
      if (o.passId) await tx.circlePass.updateMany({ where: { id: o.passId, revokedAt: null, expiresAt: { gt: now } }, data: { revokedAt: now } });
      await this.log(tx, ownerId, 'circle.pass_offer_withdrawn', o.id, requestId);
      return o.circleId;
    });
    return (await this.mine(ownerId, circleId))!;
  }

  /** Pass offers waiting for your yes. Only singles in matchmaking see them (ADR 0048). */
  async passOffers(userId: string, now = new Date()): Promise<IncomingPassOffer[]> {
    const me = await this.prisma.participantProfile.findUnique({ where: { userId }, select: { status: true } });
    if (me?.status !== 'ACTIVE') return [];
    const rows = await this.prisma.circlePassOffer.findMany({
      where: { friendId: userId, status: 'PENDING', expiresAt: { gt: now } },
      include: { circle: { include: { owner: { select: { preferredName: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
    const out: IncomingPassOffer[] = [];
    for (const o of rows) {
      if (!(await this.areFriends(this.prisma, userId, o.circle.ownerId)) || (await this.matching.isBlocked(this.prisma, userId, o.circle.ownerId))) continue;
      out.push({
        id: o.id,
        circleId: o.circleId,
        circleName: nameOf(o.circle, o.circle.owner.preferredName),
        ownerName: o.circle.owner.preferredName ?? FALLBACK_NAME,
        cover: coverOf(o.circle.cover),
        days: o.days,
        expiresAt: o.expiresAt.toISOString(),
      });
    }
    return out;
  }

  /** Say yes (the pass starts now) or "Not now" (never shown to the coordinator). */
  async respondPassOffer(userId: string, offerId: string, accept: boolean, requestId?: string): Promise<IncomingPassOffer[]> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const o = await tx.circlePassOffer.findFirst({ where: { id: offerId, friendId: userId, status: 'PENDING', expiresAt: { gt: now } }, include: { circle: true } });
      if (!o) throw notFound();
      if (!accept) {
        await tx.circlePassOffer.update({ where: { id: o.id }, data: { status: 'DECLINED', respondedAt: now } });
        await this.log(tx, userId, 'circle.pass_offer_declined', o.id, requestId);
        return;
      }
      const me = await tx.participantProfile.findUnique({ where: { userId }, select: { status: true } });
      if (me?.status !== 'ACTIVE') throw new AppError(403, 'RECOMMENDER_ONLY', 'Passes are for singles taking part in matchmaking.');
      if (!(await this.areFriends(tx, userId, o.circle.ownerId)) || (await this.matching.isBlocked(tx, userId, o.circle.ownerId))) throw notFound();
      if (!(await this.matching.ready(tx, now, [userId])).has(userId)) throw conflict('NOT_READY', 'Finish your profile first.');
      const member = await tx.circleMember.findUnique({ where: { circleId_userId: { circleId: o.circleId, userId } } });
      if (member?.status === 'ACTIVE') throw conflict('ALREADY_MEMBER', 'You’re already in this circle.');
      // A pass you already hold there ends; this one replaces it.
      await tx.circlePass.updateMany({ where: { circleId: o.circleId, seekerId: userId, revokedAt: null, expiresAt: { gt: now } }, data: { revokedAt: now } });
      await this.sharePhotos(tx, userId, requestId);
      const pass = await tx.circlePass.create({
        data: { circleId: o.circleId, seekerId: userId, visitor: true, fromOffer: true, expiresAt: new Date(now.getTime() + o.days * DAY) },
      });
      await tx.circlePassOffer.update({ where: { id: o.id }, data: { status: 'ACCEPTED', respondedAt: now, passId: pass.id } });
      await this.log(tx, userId, 'circle.pass_offer_accepted', o.id, requestId);
    });
    return this.passOffers(userId, now);
  }

  /** Approve or decline a join request. Approving records how the recommender knows them. */
  async decide(
    ownerId: string,
    memberId: string,
    decision: 'APPROVE' | 'DECLINE',
    vouch: CircleVouch | undefined,
    requestId?: string,
  ): Promise<MyCircleView> {
    let touched: string | undefined;
    await this.prisma.$transaction(async (tx) => {
      const m = await tx.circleMember.findFirst({
        where: { id: memberId, status: 'REQUESTED', circle: { ownerId } },
      });
      if (!m) throw notFound();
      if (decision === 'APPROVE') await this.recommenders.assertCanVouch(tx, ownerId);
      // Someone who asked to join on their own may be a stranger: approving them needs no vouch.
      if (decision === 'APPROVE' && !vouch && !(m.broughtById === null && m.relation === 'NOT_MET')) throw invalid('Say how you know them.');
      await tx.circleMember.update({
        where: { id: m.id },
        data:
          decision === 'APPROVE'
            ? { status: 'ACTIVE', vouch, joinedAt: new Date(), decidedAt: new Date() }
            : { status: 'DECLINED', decidedAt: new Date(), quietDecline: true },
      });
      if (decision === 'APPROVE') {
        // They asked (or a member suggested them and they said yes): letting them in makes the
        // coordinator and them friends, so everyone in a circle is the coordinator's friend (ADR 0056).
        await befriend(tx, ownerId, m.userId);
        await this.notifications.record(tx, [m.userId], 'CIRCLE_UPDATE', m.id);
      }
      await this.log(tx, ownerId, decision === 'APPROVE' ? 'circle.member_approved' : 'circle.member_declined', m.id, requestId);
      touched = m.circleId;
    });
    return (await this.mine(ownerId, touched))!;
  }

  /** Null when that was the last person, so the circle closed (ADR 0036) and you run no other. */
  async removeMember(ownerId: string, memberId: string, reason: RemoveReason, requestId?: string, note?: string): Promise<MyCircleView | null> {
    let closed = false;
    await this.prisma.$transaction(async (tx) => {
      const m = await tx.circleMember.findFirst({
        where: { id: memberId, status: { in: ['ACTIVE', 'REQUESTED'] }, circle: { ownerId } },
      });
      if (!m) throw notFound();
      await this.endMembership(tx, m.id, m.circleId, m.userId, 'REMOVED');
      // The reason stays on the record (staff, audit); the person is never told it.
      // A typed reason is encrypted: it can say something personal.
      const typed = reason === 'OTHER' && note?.trim() ? { noteEncrypted: this.crypto.encrypt(note.trim()) } : {};
      await this.log(tx, ownerId, 'circle.member_removed', m.id, requestId, { reason, ...typed });
      for (const id of await closeEmptyCircles(tx, [m.circleId])) await this.log(tx, ownerId, 'circle.closed_empty', id, requestId);
      closed = !(await tx.circle.count({ where: { id: m.circleId } }));
    });
    if (closed) return this.mine(ownerId);
    return this.mineOf(ownerId, { memberId: memberId });
  }

  private async endMembership(tx: Db, id: string, circleId: string, userId: string, status: 'REMOVED' | 'LEFT') {
    await tx.circleMember.update({
      where: { id },
      data: { status, confirms: [], showInCircle: false, spotlightOptIn: false, decidedAt: new Date() },
    });
    // Any pass they held for this circle ends with the membership.
    await tx.circlePass.updateMany({
      where: { circleId, seekerId: userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.spotlight.updateMany({
      where: { circleId, seekerId: userId, status: 'PROPOSED' },
      data: { status: 'EXPIRED' },
    });
    // Chats with fellow members end unless the pair still share another circle (ADR 0053).
    await this.conversations.settleCircleChats(tx, circleId, userId);
  }

  // ─── Passes ───────────────────────────────────────────────────────────────

  /** Let a single friend in the circle look through it. Re-granting extends the pass. */
  async grantPass(ownerId: string, memberId: string, requestId?: string): Promise<MyCircleView> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const m = await tx.circleMember.findFirst({
        where: { id: memberId, status: 'ACTIVE', circle: { ownerId } },
      });
      if (!m) throw notFound();
      if (!(await this.matching.ready(tx, now, [m.userId])).has(m.userId)) {
        throw conflict('NOT_READY', 'They need to finish setting up their profile first.');
      }
      const expiresAt = new Date(now.getTime() + this.rules.passDays * DAY);
      const current = await tx.circlePass.findFirst({
        where: { circleId: m.circleId, seekerId: m.userId, revokedAt: null, expiresAt: { gt: now } },
      });
      if (current) {
        await tx.circlePass.update({ where: { id: current.id }, data: { expiresAt } });
      } else {
        await tx.circlePass.create({ data: { circleId: m.circleId, seekerId: m.userId, expiresAt } });
        await this.notifications.record(tx, [m.userId], 'CIRCLE_UPDATE', m.id);
      }
      if (m.passAskOpen) await tx.circleMember.update({ where: { id: m.id }, data: { passAskOpen: false } });
      await this.log(tx, ownerId, 'circle.pass_granted', m.id, requestId);
    });
    return this.mineOf(ownerId, { memberId: memberId });
  }

  /**
   * A member asks their recommender for a pass. Asking again while an ask stands does nothing
   * (no second notification); after a few days they may ask again.
   */
  async askForPass(userId: string, circleId: string, requestId?: string): Promise<{ passAskedAt: string }> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `pass-ask:${userId}:${circleId}`);
      const m = await tx.circleMember.findFirst({ where: { circleId, userId, status: 'ACTIVE' }, include: { circle: { select: { ownerId: true } } } });
      if (!m) throw notFound();
      const pass = await tx.circlePass.findFirst({ where: { circleId, seekerId: userId, revokedAt: null, expiresAt: { gt: now } } });
      if (pass) throw conflict('PASS_ACTIVE', 'You already have a pass to this circle.');
      if (!(await this.matching.ready(tx, now, [userId])).has(userId)) {
        throw conflict('NOT_READY', 'Finish your profile first, so they can give you a pass.');
      }
      const standing = askShown(m, now);
      if (standing) return { passAskedAt: standing };
      await tx.circleMember.update({ where: { id: m.id }, data: { passAskedAt: now, passAskOpen: true } });
      await this.notifications.record(tx, [m.circle.ownerId], 'CIRCLE_UPDATE', m.id);
      await this.log(tx, userId, 'circle.pass_asked', m.id, requestId);
      return { passAskedAt: now.toISOString() };
    });
  }

  /** The recommender says "Not now" to a pass ask. The member is not told. */
  async dismissPassAsk(ownerId: string, memberId: string, requestId?: string): Promise<MyCircleView> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.circleMember.updateMany({
        where: { id: memberId, status: 'ACTIVE', passAskOpen: true, circle: { ownerId } },
        data: { passAskOpen: false },
      });
      if (!count) throw notFound();
      await this.log(tx, ownerId, 'circle.pass_ask_dismissed', memberId, requestId);
    });
    return this.mineOf(ownerId, { memberId: memberId });
  }

  async revokePass(ownerId: string, passId: string, requestId?: string): Promise<MyCircleView> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.circlePass.updateMany({
        where: { id: passId, revokedAt: null, circle: { ownerId } },
        data: { revokedAt: new Date() },
      });
      if (!count) throw notFound();
      await this.log(tx, ownerId, 'circle.pass_revoked', passId, requestId);
    });
    return this.mineOf(ownerId, { passId: passId });
  }

  // ─── Spotlight ────────────────────────────────────────────────────────────

  /** The recommender offers a Spotlight; nothing is sent until the friend agrees. */
  async offerSpotlight(ownerId: string, memberId: string, requestId?: string): Promise<MyCircleView> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const m = await tx.circleMember.findFirst({
        where: { id: memberId, status: 'ACTIVE', circle: { ownerId } },
        include: { user: { select: { hostedAt: true } } },
      });
      if (!m) throw notFound();
      // A profile shown before its owner joined (ADR 0055) stays in the circle only.
      if (m.user.hostedAt) throw conflict('NOT_READY', 'They need to join MyAlárinà first.');
      await lockKey(tx, `spotlight:${m.circleId}`);
      if (!(await this.matching.ready(tx, now, [m.userId])).has(m.userId)) {
        throw conflict('NOT_READY', 'They need to finish setting up their profile first.');
      }
      // One member in the Spotlight at a time, per circle; and one Spotlight at a time per person.
      const circleUsed = await tx.spotlight.count({ where: { circleId: m.circleId, ...liveSpotlight(now) } });
      if (circleUsed) throw conflict('SPOTLIGHT_LIMIT', 'Someone is already in the Spotlight. Withdraw theirs to choose someone else.');
      const seekerUsed = await tx.spotlight.count({ where: { seekerId: m.userId, ...liveSpotlight(now) } });
      if (seekerUsed) throw conflict('SPOTLIGHT_LIMIT', 'They’re already in a Spotlight.');
      await tx.spotlight.create({
        data: {
          circleId: m.circleId,
          seekerId: m.userId,
          expiresAt: new Date(now.getTime() + SPOTLIGHT_OFFER_DAYS * DAY),
        },
      });
      await this.notifications.record(tx, [m.userId], 'CIRCLE_UPDATE', m.id);
      await this.log(tx, ownerId, 'circle.spotlight_offered', m.id, requestId);
    });
    return this.mineOf(ownerId, { memberId: memberId });
  }

  /**
   * The friend agrees: their profile goes, as an "Interested", to up to SPOTLIGHT_MAX members of
   * the circle who opted in to Spotlights and who meet every matching rule both ways. Someone who
   * already said "Interested" in the friend is matched straight away.
   */
  async acceptSpotlight(userId: string, spotlightId: string, requestId?: string): Promise<{ sent: number }> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const s = await tx.spotlight.findFirst({
        where: { id: spotlightId, seekerId: userId, status: 'PROPOSED', expiresAt: { gt: now } },
        include: { circle: { include: { owner: { select: { preferredName: true } } } } },
      });
      if (!s) throw notFound();
      await lockKey(tx, `spotlight:${s.circleId}`);
      const member = await tx.circleMember.findFirst({
        where: { circleId: s.circleId, userId, status: 'ACTIVE' },
      });
      if (!member) throw notFound();
      await this.sharePhotos(tx, userId, requestId);
      const pool = await tx.circleMember.findMany({
        where: {
          circleId: s.circleId,
          status: 'ACTIVE',
          spotlightOptIn: true,
          userId: { notIn: [userId, s.circle.ownerId] },
        },
        select: { userId: true },
      });
      const eligible = await this.eligibleFor(tx, userId, pool.map((p) => p.userId), now);
      // Random order so the same members are not always first.
      const chosen = eligible.sort(() => Math.random() - 0.5).slice(0, this.rules.spotlightMax);
      let sent = 0;
      for (const toId of chosen) {
        const res = await this.sendInterest(tx, userId, toId, s.circleId, 'SPOTLIGHT', now, s.circle.ownerId);
        if (res) sent++;
      }
      await tx.spotlight.update({
        where: { id: s.id },
        data: { status: 'SENT', sentAt: now, sentCount: sent },
      });
      await this.log(tx, userId, 'circle.spotlight_sent', s.id, requestId, { sent });
      return { sent };
    });
  }

  /**
   * The coordinator withdraws a Spotlight. Offered but not yet agreed: it simply ends. Already sent:
   * every "Interested" it sent that hasn't been answered is taken back, so those members stop
   * seeing it. A match already made stays: two people said yes, and that is theirs.
   */
  async withdrawSpotlight(ownerId: string, spotlightId: string, requestId?: string): Promise<MyCircleView> {
    const now = new Date();
    let circleId = '';
    await this.prisma.$transaction(async (tx) => {
      const s = await tx.spotlight.findFirst({
        where: { id: spotlightId, status: { in: ['PROPOSED', 'SENT'] }, circle: { ownerId } },
      });
      if (!s) throw notFound();
      circleId = s.circleId;
      await lockKey(tx, `spotlight:${s.circleId}`);
      let withdrawn = 0;
      if (s.status === 'SENT' && s.sentAt) {
        ({ count: withdrawn } = await tx.interest.updateMany({
          where: { fromId: s.seekerId, circleId: s.circleId, source: 'SPOTLIGHT', status: 'PENDING', createdAt: { gte: s.sentAt } },
          data: { status: 'EXPIRED', expiresAt: now },
        }));
      }
      await tx.spotlight.update({ where: { id: s.id }, data: { status: 'EXPIRED', expiresAt: now } });
      await this.log(tx, ownerId, 'circle.spotlight_withdrawn', s.id, requestId, { withdrawn });
    });
    return (await this.mine(ownerId, circleId))!;
  }

  async declineSpotlight(userId: string, spotlightId: string, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.spotlight.updateMany({
        where: { id: spotlightId, seekerId: userId, status: 'PROPOSED' },
        data: { status: 'DECLINED' },
      });
      if (!count) throw notFound();
      await this.log(tx, userId, 'circle.spotlight_declined', spotlightId, requestId);
    });
  }

  // ─── Membership (the friend's side) ───────────────────────────────────────

  async memberships(userId: string, now = new Date()): Promise<MembershipView[]> {
    // An invite from someone whose recommender application is still pending isn't shown yet.
    const vouching = this.recommenders.vouchingFilter();
    const rows = await this.prisma.circleMember.findMany({
      where: {
        userId,
        ...(vouching ? { NOT: { status: 'INVITED', broughtById: null, circle: { owner: { NOT: vouching } } } } : {}),
        OR: [
          { status: { in: ['ACTIVE', 'REQUESTED', 'INVITED'] } },
          // A coordinator's "Not now" looks like a request still waiting, for a while.
          { status: 'DECLINED', quietDecline: true, decidedAt: { gt: new Date(now.getTime() - REINVITE_AFTER_DECLINE_DAYS * DAY) } },
        ],
      },
      include: {
        broughtBy: { select: { preferredName: true } },
        circle: {
          include: {
            owner: { select: { preferredName: true } },
            passes: { where: { seekerId: userId, revokedAt: null, expiresAt: { gt: now } } },
            spotlights: { where: { seekerId: userId, status: 'PROPOSED', expiresAt: { gt: now } } },
            _count: { select: { members: { where: { status: 'ACTIVE' } } } },
          },
        },
      },
      orderBy: { requestedAt: 'desc' },
    });
    // Faces for circles you hold a pass to: the same people Discover may show you (ADR 0031).
    const isOpen = (m: (typeof rows)[number]) => m.circle._count.members >= CIRCLE_OPENS_AT;
    const passCircles = rows
      .filter((m) => m.status === 'ACTIVE' && isOpen(m) && (m.circle.membersBrowse || m.circle.passes.length))
      .map((m) => m.circleId);
    const blocked = passCircles.length
      ? await this.prisma.block.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] }, select: { blockerId: true, blockedId: true } })
      : [];
    const blockedIds = new Set(blocked.flatMap((b) => [b.blockerId, b.blockedId]));
    const faces = passCircles.length
      ? await this.prisma.circleMember.findMany({
          where: {
            circleId: { in: passCircles },
            status: 'ACTIVE',
            showInCircle: true,
            userId: { not: userId },
            user: {
              status: 'ACTIVE',
              participantProfile: { status: 'ACTIVE', photos: { some: {} } },
              consents: { some: { type: 'PROFILE_PHOTO_DISCLOSURE', status: 'GRANTED', withdrawnAt: null } },
            },
          },
          select: { circleId: true, userId: true },
          orderBy: { joinedAt: 'asc' },
        })
      : [];
    // Only faces you could actually browse there: genotype and the other hard rules (ADR 0038).
    const browsable = new Set(await this.eligibleFor(this.prisma, userId, [...new Set(faces.map((f) => f.userId))], now));
    const preview = new Map<string, string[]>();
    for (const f of faces) {
      if (blockedIds.has(f.userId) || !browsable.has(f.userId)) continue;
      const list = preview.get(f.circleId) ?? [];
      if (list.length < 4) list.push(f.userId);
      preview.set(f.circleId, list);
    }
    const friendRows = await this.prisma.friendship.findMany({
      where: { status: 'ACCEPTED', OR: [{ lowId: userId }, { highId: userId }] },
      select: { lowId: true, highId: true },
    });
    const friendIds = new Set(friendRows.map((f) => (f.lowId === userId ? f.highId : f.lowId)));
    const sisters = await activeSisters(this.prisma, rows.filter((m) => m.status === 'ACTIVE').map((m) => m.circleId), now);
    return rows.map((m) => {
      const pass = m.circle.passes[0];
      const sister = m.status === 'ACTIVE' ? sisters.get(m.circleId) : undefined;
      const offer = m.circle.spotlights[0];
      return {
        bio: m.circle.bio,
        state: m.circle.state,
        cover: coverOf(m.circle.cover),
        membersBand: band(m.circle._count.members),
        preview: (pass || m.circle.membersBrowse) && m.status === 'ACTIVE' ? (preview.get(m.circleId) ?? []) : [],
        circleId: m.circleId,
        circleName: nameOf(m.circle, m.circle.owner.preferredName),
        ownerName: m.circle.owner.preferredName ?? FALLBACK_NAME,
        ownerFriendId: friendIds.has(m.circle.ownerId) && !blockedIds.has(m.circle.ownerId) ? m.circle.ownerId : null,
        // A coordinator's quiet "Not now" still reads as waiting.
        status: m.status === 'DECLINED' ? 'REQUESTED' : m.status,
        vouch: m.vouch,
        confirms: sortConfirms(m.confirms),
        showInCircle: m.showInCircle,
        showToVisitors: m.showToVisitors,
        spotlightOptIn: m.spotlightOptIn,
        pass: pass ? { id: pass.id, expiresAt: pass.expiresAt.toISOString() } : null,
        passAskedAt: m.status === 'ACTIVE' && !pass && !m.circle.membersBrowse ? askShown(m, now) : null,
        spotlightOffer: offer ? { id: offer.id, expiresAt: offer.expiresAt.toISOString() } : null,
        invite:
          m.status === 'INVITED' ? { broughtBy: m.broughtById ? (m.broughtBy?.preferredName ?? FALLBACK_NAME) : null } : null,
        browse: m.status === 'ACTIVE' && m.circle.membersBrowse && isOpen(m),
        open: isOpen(m),
        inSisterCircles: !m.sisterOptOut,
        sister: sister
          ? {
              circleName: nameOf(sister.circle, sister.circle.owner.preferredName),
              ownerName: sister.circle.owner.preferredName ?? FALLBACK_NAME,
              endsAt: sister.expiresAt.toISOString(),
            }
          : null,
      };
    });
  }

  /**
   * Ask to join a circle you can see (ADR 0033). Your card goes to the coordinator, who decides.
   * A "Not now" is never shown: you keep seeing "asked". Repeats and recent noes look like success.
   */
  async requestToJoin(userId: string, circleId: string, dto: { note?: string | null }, requestId?: string): Promise<MembershipView[]> {
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `circle-member:${circleId}:${userId}`);
      const circle = await tx.circle.findUnique({ where: { id: circleId } });
      if (!circle || circle.ownerId === userId || !(await this.canSee(tx, userId, circle))) throw notFound();
      const profile = await tx.participantProfile.findUnique({ where: { userId }, select: { status: true } });
      if (profile?.status !== 'ACTIVE') {
        throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'NOT_READY', 'Finish your profile first. Singles Circles are for people looking to meet someone.');
      }
      const missing = ((await this.checksFor(tx, [userId], circle, new Date())).get(userId) ?? []).filter((x) => !x.ok);
      if (missing.length) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'REQUIREMENTS_NOT_MET',
          `This circle asks for: ${missing.map((x) => REQUIREMENT_LABELS[x.key].toLowerCase()).join(', ')}.`,
        );
      }
      const existing = await tx.circleMember.findUnique({ where: { circleId_userId: { circleId, userId } } });
      if (existing && existing.status !== 'LEFT' && existing.status !== 'DECLINED') return;
      if (existing && this.declinedRecently(existing)) return;
      const open = await tx.circleMember.count({ where: { userId, status: 'REQUESTED', broughtById: null } });
      if (open >= MAX_OPEN_JOIN_REQUESTS) throw conflict('TOO_MANY_REQUESTS', 'Wait for some of your requests to be answered first.');
      // Asking shares your card and photos with the coordinator so they can decide.
      await this.sharePhotos(tx, userId, requestId);
      const known = await this.areFriends(tx, userId, circle.ownerId);
      const now = new Date();
      const note = dto.note?.replace(/\s+/g, ' ').trim() || null;
      // Their words to the coordinator, encrypted at rest like every other private note.
      const noteEncrypted = note ? this.crypto.encrypt(note) : null;
      const data = { status: 'REQUESTED' as const, quietDecline: false, vouch: null, broughtById: null, relation: known ? ('FRIEND' as const) : ('NOT_MET' as const), noteEncrypted, requestedAt: now, invitedAt: null, decidedAt: null, joinedAt: null, showInCircle: true };
      const row = existing
        ? await tx.circleMember.update({ where: { id: existing.id }, data })
        : await tx.circleMember.create({ data: { circleId, userId, ...data } });
      await this.notifications.record(tx, [circle.ownerId], 'CIRCLE_UPDATE', row.id);
      await this.log(tx, userId, 'circle.join_requested', row.id, requestId);
    });
    return this.memberships(userId);
  }

  /**
   * The coordinator adds a friend straight in (ADR 0032). They've vouched, so once the friend says
   * yes they're a member. Nothing happens until then.
   */
  async addMember(ownerId: string, friendId: string, vouch: CircleVouch, requestId?: string, only?: string, said: VouchConfirm[] = []): Promise<MyCircleView> {
    // ADR 0084: single and serious are the least a vouch says. Older apps send none at all.
    const confirms = sortConfirms(said);
    if (confirms.length && !confirmsComplete(confirms)) throw vouchIncomplete();
    let circleId = only;
    await this.prisma.$transaction(async (tx) => {
      const circle = await this.ownedCircle(tx, ownerId, only);
      if (!circle) throw notFound();
      circleId = circle.id;
      if (friendId === ownerId || !(await this.areFriends(tx, ownerId, friendId))) throw notFound();
      await this.recommenders.assertCanVouch(tx, ownerId, { orPending: true });
      const approved = await this.recommenders.isApproved(tx, ownerId);
      await lockKey(tx, `circle-member:${circle.id}:${friendId}`);
      const existing = await tx.circleMember.findUnique({ where: { circleId_userId: { circleId: circle.id, userId: friendId } } });
      if (existing?.status === 'ACTIVE' || existing?.status === 'INVITED') return;
      if (existing?.status === 'REQUESTED') {
        // They already said yes to being brought in: adding them is approving them, which needs approval.
        if (!approved) await this.recommenders.assertCanVouch(tx, ownerId);
        await tx.circleMember.update({
          where: { id: existing.id },
          // Not what the coordinator confirms: they said yes before seeing it (ADR 0084).
          data: { status: 'ACTIVE', vouch, confirms: [], joinedAt: new Date(), decidedAt: new Date() },
        });
        await this.notifications.record(tx, [friendId], 'CIRCLE_UPDATE', existing.id);
        await this.log(tx, ownerId, 'circle.member_approved', existing.id, requestId);
        return;
      }
      // Said no recently: not asked again so soon. Same answer as success. (The coordinator's own
      // earlier "Not now" doesn't stop them changing their mind.)
      if (existing && !existing.quietDecline && this.declinedRecently(existing)) return;
      const data = { status: 'INVITED' as const, quietDecline: false, vouch, confirms, broughtById: null, invitedAt: new Date(), decidedAt: null, joinedAt: null };
      const row = existing
        ? await tx.circleMember.update({ where: { id: existing.id }, data })
        : await tx.circleMember.create({ data: { circleId: circle.id, userId: friendId, ...data } });
      // Held while the coordinator's application is pending: approval sends it.
      if (approved) await this.notifications.record(tx, [friendId], 'CIRCLE_UPDATE', row.id);
      await this.log(tx, ownerId, 'circle.member_invited', row.id, requestId);
    });
    return (await this.mine(ownerId, circleId))!;
  }

  // ─── Asked by a friend (ADR 0044) ─────────────────────────────────────────

  /**
   * The coordinator's yes to "Give them a pass": a 24-hour visitor pass to their circle. Nothing
   * happens (quietly) if they're already in it, already hold a pass, or either has blocked the other.
   */
  async passFromReferral(tx: Db, ownerId: string, circleId: string, userId: string, requestId?: string): Promise<void> {
    const circle = await tx.circle.findFirst({ where: { id: circleId, ownerId } });
    if (!circle) throw notFound();
    if (await this.matching.isBlocked(tx, ownerId, userId)) return;
    const now = new Date();
    const member = await tx.circleMember.findUnique({ where: { circleId_userId: { circleId, userId } } });
    if (member?.status === 'ACTIVE') return;
    const current = await tx.circlePass.findFirst({ where: { circleId, seekerId: userId, revokedAt: null, expiresAt: { gt: now } } });
    if (current) return;
    await tx.circlePass.create({ data: { circleId, seekerId: userId, visitor: true, expiresAt: new Date(now.getTime() + VISITOR_PASS_HOURS * 3_600_000) } });
    await this.notifications.record(tx, [userId], 'CIRCLE_UPDATE', circleId);
    await this.log(tx, ownerId, 'circle.visit_granted', circleId, requestId, { fromReferral: true });
  }

  /**
   * The coordinator's yes to "Invite them to join": an invitation they accept or decline themselves,
   * vouched "through a friend". Quietly nothing if they're already in or invited, said no recently,
   * or either has blocked the other.
   */
  async inviteFromReferral(tx: Db, ownerId: string, circleId: string, userId: string, requestId?: string): Promise<void> {
    const circle = await tx.circle.findFirst({ where: { id: circleId, ownerId } });
    if (!circle) throw notFound();
    if (await this.matching.isBlocked(tx, ownerId, userId)) return;
    await lockKey(tx, `circle-member:${circleId}:${userId}`);
    const existing = await tx.circleMember.findUnique({ where: { circleId_userId: { circleId, userId } } });
    if (existing?.status === 'ACTIVE' || existing?.status === 'INVITED') return;
    if (existing && existing.status !== 'REQUESTED' && this.declinedRecently(existing)) return;
    const data = { status: 'INVITED' as const, quietDecline: false, vouch: 'THROUGH_FRIEND' as const, confirms: [], broughtById: null, invitedAt: new Date(), decidedAt: null, joinedAt: null };
    const row = existing
      ? await tx.circleMember.update({ where: { id: existing.id }, data })
      : await tx.circleMember.create({ data: { circleId, userId, ...data } });
    await this.notifications.record(tx, [userId], 'CIRCLE_UPDATE', row.id);
    await this.log(tx, ownerId, 'circle.member_invited', row.id, requestId, { fromReferral: true });
  }

  /**
   * Friends a member could bring into a circle they're in. It never says whether a friend is
   * single or has a profile: anyone asked decides for themselves.
   */
  async bringInCandidates(userId: string, circleId: string): Promise<BringInCandidate[]> {
    const circle = await this.memberCircle(this.prisma, userId, circleId);
    const friendIds = (await this.friendIds(this.prisma, userId)).filter((id) => id !== circle.ownerId);
    if (!friendIds.length) return [];
    const [people, rows] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: friendIds }, status: 'ACTIVE' }, select: { id: true, preferredName: true } }),
      this.prisma.circleMember.findMany({ where: { circleId, userId: { in: friendIds } }, select: { userId: true, status: true, broughtById: true } }),
    ]);
    const byId = new Map(rows.map((m) => [m.userId, m]));
    return people
      .map((p): BringInCandidate => {
        const m = byId.get(p.id);
        // Only what the member can already know: someone's in (they'd see them), or they asked.
        const status = m?.status === 'ACTIVE' ? 'MEMBER' : m && m.broughtById === userId && m.status !== 'LEFT' && m.status !== 'REMOVED' ? 'ASKED' : null;
        return { userId: p.id, name: p.preferredName ?? FALLBACK_NAME, status };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * A member brings a friend in (ADR 0032). The friend is asked first; only if they say yes does
   * their card go to the coordinator, who decides. The member is never told how either went.
   */
  async bringIn(userId: string, circleId: string, friendId: string, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const circle = await this.memberCircle(tx, userId, circleId);
      if (friendId === userId || friendId === circle.ownerId || !(await this.areFriends(tx, userId, friendId))) throw notFound();
      await lockKey(tx, `circle-member:${circleId}:${friendId}`);
      const open = await tx.circleMember.count({ where: { broughtById: userId, status: 'INVITED' } });
      if (open >= MAX_OPEN_BRING_INS) throw conflict('TOO_MANY_REQUESTS', 'Wait for some of your friends to answer first.');
      const existing = await tx.circleMember.findUnique({ where: { circleId_userId: { circleId, userId: friendId } } });
      // Already in, already asked, removed by the coordinator, or said no lately: nothing to send,
      // and the same answer as success so none of that is spelled out.
      if (existing && (existing.status !== 'LEFT' && existing.status !== 'DECLINED')) return;
      if (existing && this.declinedRecently(existing)) return;
      const data = { status: 'INVITED' as const, vouch: null, broughtById: userId, invitedAt: new Date(), decidedAt: null, joinedAt: null };
      const row = existing
        ? await tx.circleMember.update({ where: { id: existing.id }, data })
        : await tx.circleMember.create({ data: { circleId, userId: friendId, ...data } });
      await this.notifications.record(tx, [friendId], 'CIRCLE_UPDATE', row.id);
      await this.log(tx, userId, 'circle.brought_in', row.id, requestId);
    });
  }

  /**
   * Say yes to a circle invite. Only singles with a matchmaking profile can be members. Brought in
   * by a member: your card goes to the coordinator, who decides. Added by the coordinator: you're in.
   */
  async acceptInvite(
    userId: string,
    circleId: string,
    dto: { showInCircle?: boolean; quietEntrance?: boolean },
    requestId?: string,
  ): Promise<MembershipView[]> {
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `participant:${userId}`);
      const m = await tx.circleMember.findFirst({ where: { circleId, userId, status: 'INVITED' }, include: { circle: true } });
      if (!m) throw notFound();
      const profile = await tx.participantProfile.findUnique({ where: { userId }, select: { status: true } });
      if (profile?.status !== 'ACTIVE') {
        throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'NOT_READY', 'Finish your profile first. Singles Circles are for people looking to meet someone.');
      }
      const missing = ((await this.checksFor(tx, [userId], m.circle, new Date())).get(userId) ?? []).filter((x) => !x.ok);
      if (missing.length) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'REQUIREMENTS_NOT_MET',
          `This circle asks for: ${missing.map((x) => REQUIREMENT_LABELS[x.key].toLowerCase()).join(', ')}.`,
        );
      }
      // Being in a circle shares your card and photos (with the coordinator, then members).
      await this.sharePhotos(tx, userId, requestId);
      const show = dto.showInCircle !== false;
      const now = new Date();
      if (m.vouch) {
        await this.recommenders.assertCanVouch(tx, m.circle.ownerId, { forSomeoneElse: true });
        await tx.circleMember.update({
          where: { id: m.id },
          data: { status: 'ACTIVE', joinedAt: now, decidedAt: now, showInCircle: show, quietEntrance: dto.quietEntrance === true },
        });
        // Saying yes to a coordinator's invite makes you their friend, however it reached you
        // (ADR 0037, 0056): everyone in a circle is the coordinator's friend.
        await befriend(tx, m.circle.ownerId, userId, now);
        await this.notifications.record(tx, [m.circle.ownerId], 'CIRCLE_UPDATE', m.id);
        await this.log(tx, userId, 'circle.invite_accepted', m.id, requestId);
      } else {
        await tx.circleMember.update({
          where: { id: m.id },
          data: { status: 'REQUESTED', requestedAt: now, showInCircle: show, quietEntrance: dto.quietEntrance === true },
        });
        await this.notifications.record(tx, [m.circle.ownerId], 'CIRCLE_UPDATE', m.id);
        await this.log(tx, userId, 'circle.invite_accepted', m.id, requestId);
      }
    });
    return this.memberships(userId);
  }

  /** Say no to a circle invite. Nobody is told; you won't be asked into this circle again soon. */
  async declineInvite(userId: string, circleId: string, requestId?: string): Promise<MembershipView[]> {
    await this.prisma.$transaction(async (tx) => {
      const m = await tx.circleMember.findFirst({ where: { circleId, userId, status: 'INVITED' } });
      if (!m) throw notFound();
      await tx.circleMember.update({ where: { id: m.id }, data: { status: 'DECLINED', confirms: [], decidedAt: new Date() } });
      await this.log(tx, userId, 'circle.invite_declined', m.id, requestId);
    });
    return this.memberships(userId);
  }

  private declinedRecently(m: { status: string; decidedAt: Date | null }): boolean {
    return m.status === 'REMOVED' || (m.status === 'DECLINED' && !!m.decidedAt && m.decidedAt.getTime() > Date.now() - REINVITE_AFTER_DECLINE_DAYS * DAY);
  }

  /** A circle the user is an active member of. */
  private async memberCircle(db: Db, userId: string, circleId: string) {
    const m = await db.circleMember.findFirst({ where: { circleId, userId, status: 'ACTIVE' }, include: { circle: true } });
    if (!m) throw notFound();
    return m.circle;
  }

  private async areFriends(db: Db, a: string, b: string): Promise<boolean> {
    const [lowId, highId] = a < b ? [a, b] : [b, a];
    return (await db.friendship.count({ where: { lowId, highId, status: 'ACCEPTED' } })) > 0;
  }

  private async friendIds(db: Db, userId: string): Promise<string[]> {
    const rows = await db.friendship.findMany({
      where: { status: 'ACCEPTED', OR: [{ lowId: userId }, { highId: userId }] },
      select: { lowId: true, highId: true },
    });
    return rows.map((f) => (f.lowId === userId ? f.highId : f.lowId));
  }

  /** PUBLIC: listed. FRIENDS / PRIVATE: not in Find a Circle. */
  private visibilityFields(dto: { visibility?: CircleVisibility; listed?: boolean }) {
    const visibility = dto.visibility ?? (dto.listed === true ? 'PUBLIC' : dto.listed === false ? 'FRIENDS' : undefined);
    return visibility ? { visibility, listed: visibility === 'PUBLIC' } : {};
  }

  /**
   * Whether someone outside a circle may see it exists: PUBLIC to anyone, FRIENDS to friends of
   * the coordinator only (ADR 0033: never through a member, which would say they're single),
   * PRIVATE to nobody outside.
   */
  async canSee(db: Db, userId: string, circle: { id: string; ownerId: string; visibility: CircleVisibility }): Promise<boolean> {
    if (circle.visibility === 'PRIVATE') return false;
    // A circle with fewer than two singles isn't open yet: nobody outside knows it exists (ADR 0036).
    if ((await db.circleMember.count({ where: { circleId: circle.id, status: 'ACTIVE' } })) < CIRCLE_OPENS_AT) return false;
    if (circle.visibility === 'PUBLIC') return true;
    return this.areFriends(db, userId, circle.ownerId);
  }

  /** The coordinator's entry requirements, checked for each person. Only ✓ or ✗ leaves here. */
  private async checksFor(
    db: Db,
    userIds: string[],
    circle: { requirements: EntryRequirement[]; state: NigerianState | null },
    now: Date,
  ): Promise<Map<string, RequirementCheck[]>> {
    const out = new Map<string, RequirementCheck[]>();
    if (!userIds.length) return out;
    const need = circle.requirements;
    const [users, verified] = await Promise.all([
      db.user.findMany({
        where: { id: { in: userIds } },
        select: {
          id: true,
          emailVerifiedAt: true,
          participantProfile: { select: { status: true, state: true, intention: { select: { userId: true } }, _count: { select: { photos: true } } } },
        },
      }),
      need.includes('ID_VERIFIED')
        ? db.verificationRecord.findMany({ where: { userId: { in: userIds }, status: 'VERIFIED', expiresAt: { gt: now } }, select: { userId: true } })
        : Promise.resolve([]),
    ]);
    const idOk = new Set(verified.map((v) => v.userId));
    for (const u of users) {
      const p = u.participantProfile;
      const ok: Record<EntryRequirement, boolean> = {
        EMAIL_VERIFIED: !!u.emailVerifiedAt,
        ID_VERIFIED: idOk.has(u.id),
        PROFILE_COMPLETE: p?.status === 'ACTIVE' && p._count.photos > 0,
        INTENTION_SET: !!p?.intention,
        SAME_STATE: !circle.state || p?.state === circle.state,
      };
      out.set(u.id, need.map((key) => ({ key, ok: ok[key] })));
    }
    return out;
  }

  /** What visiting a circle you're not in looks like for you right now. */
  async visit(userId: string, circleId: string, now = new Date()): Promise<VisitView> {
    return this.visitState(this.prisma, userId, circleId, now);
  }

  private async visitState(db: Db, userId: string, circleId: string, now: Date): Promise<VisitView> {
    const circle = await db.circle.findUnique({ where: { id: circleId } });
    if (!circle || circle.ownerId === userId || !(await this.canSee(db, userId, circle))) throw notFound();
    const member = await db.circleMember.findFirst({ where: { circleId, userId, status: { in: ['ACTIVE', 'INVITED', 'REQUESTED'] } } });
    if (member) throw notFound();
    const [checks, pass, lastVisit, asked, ready, today, plus] = await Promise.all([
      this.checksFor(db, [userId], circle, now).then((m) => m.get(userId) ?? []),
      db.circlePass.findFirst({ where: { circleId, seekerId: userId, revokedAt: null, expiresAt: { gt: now } } }),
      db.circlePass.findFirst({ where: { circleId, seekerId: userId, visitor: true, fromOffer: false, grantedAt: { gt: new Date(now.getTime() - VISIT_AGAIN_DAYS * DAY) } }, orderBy: { grantedAt: 'desc' }, select: { grantedAt: true } }),
      // Any ask that didn't end in a pass stands for the full 30 days, Plus or not: a "Not now"
      // must look just like an ask still waiting (ADR 0044).
      db.circleVisitRequest.findFirst({ where: { circleId, seekerId: userId, status: { not: 'GRANTED' }, createdAt: { gt: new Date(now.getTime() - VISIT_AGAIN_DAYS * DAY) } } }),
      this.matching.ready(db, now, [userId]).then((r) => r.has(userId)),
      db.circlePass.count({ where: { circleId, visitor: true, fromOffer: false, grantedAt: { gt: new Date(now.getTime() - DAY) } } }),
      this.plus.has(userId, now),
    ]);
    const askedShown = !!asked;
    // Plus (ADR 0065 §2.7): visit the same circle again after PLUS_VISIT_AGAIN_DAYS, not 30.
    const recentForPlus = !!lastVisit && lastVisit.grantedAt.getTime() > now.getTime() - this.config.plus.visitAgainDays * DAY;
    const recent = plus ? recentForPlus : !!lastVisit;
    const blocked: VisitView['blocked'] = pass
      ? null
      : circle.visitorPasses === 'OFF'
        ? 'OFF'
        : !ready
          ? 'NOT_READY'
          : checks.some((x) => !x.ok)
            ? 'REQUIREMENTS'
            : recent || askedShown
              ? 'RECENT'
              : circle.visitorPasses === 'AUTO' && today >= AUTO_VISITS_PER_DAY
                ? 'FULL'
                : null;
    return {
      circleId,
      mode: circle.visitorPasses,
      checks,
      pass: pass ? { expiresAt: pass.expiresAt.toISOString() } : null,
      asked: askedShown && !pass,
      blocked,
      passHours: this.visitorPassHours(plus),
      plusSooner: blocked === 'RECENT' && !plus && !askedShown && !recentForPlus,
    };
  }

  /** How long a visitor pass from a visit lasts: 24 hours, or PLUS_VISITOR_PASS_DAYS with Plus. */
  private visitorPassHours(plus: boolean): number {
    return plus ? this.config.plus.visitorPassDays * 24 : VISITOR_PASS_HOURS;
  }

  /**
   * Ask to visit (ADR 0032). Automatic: a 24-hour pass straight away. Ask me: the coordinator sees
   * your profile and decides; "Not now" is never shown to you.
   */
  async requestVisit(userId: string, circleId: string, requestId?: string): Promise<VisitView> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `circle-visit:${circleId}`);
      const state = await this.visitState(tx, userId, circleId, now);
      if (state.pass || state.asked) return;
      // Free has used this circle's visit for the month; with Plus they could go again now.
      if (state.plusSooner) await this.plus.require(userId, 'PASSES', now);
      if (state.blocked) {
        throw conflict('VISIT_NOT_POSSIBLE', state.blocked === 'REQUIREMENTS' ? "You don't meet this circle's requirements yet." : state.blocked === 'NOT_READY' ? 'Finish your profile first.' : 'Visiting isn’t open right now.');
      }
      const circle = await tx.circle.findUniqueOrThrow({ where: { id: circleId } });
      if (circle.visitorPasses === 'AUTO') {
        await this.sharePhotos(tx, userId, requestId);
        await tx.circlePass.create({ data: { circleId, seekerId: userId, visitor: true, expiresAt: new Date(now.getTime() + state.passHours * 3_600_000) } });
        await this.log(tx, userId, 'circle.visit_granted', circleId, requestId, { automatic: true });
      } else {
        // Asking shares your card and photos with the coordinator.
        await this.sharePhotos(tx, userId, requestId);
        const req = await tx.circleVisitRequest.create({ data: { circleId, seekerId: userId } });
        await this.notifications.record(tx, [circle.ownerId], 'CIRCLE_UPDATE', req.id);
        await this.log(tx, userId, 'circle.visit_requested', circleId, requestId);
      }
    });
    return this.visit(userId, circleId);
  }

  /** The coordinator answers a visit request. "Not now" is silent. */
  async decideVisit(ownerId: string, requestIdParam: string, approve: boolean, requestId?: string): Promise<MyCircleView> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const req = await tx.circleVisitRequest.findFirst({ where: { id: requestIdParam, status: 'PENDING', circle: { ownerId } } });
      if (!req) throw notFound();
      await tx.circleVisitRequest.update({ where: { id: req.id }, data: { status: approve ? 'GRANTED' : 'DISMISSED', decidedAt: now } });
      if (approve) {
        // How long is decided now, by whether the asker has Plus at this moment (ADR 0065 §2.7).
        const hours = this.visitorPassHours(await this.plus.has(req.seekerId, now));
        await tx.circlePass.create({ data: { circleId: req.circleId, seekerId: req.seekerId, visitor: true, expiresAt: new Date(now.getTime() + hours * 3_600_000) } });
        await this.notifications.record(tx, [req.seekerId], 'CIRCLE_UPDATE', req.id);
      }
      await this.log(tx, ownerId, approve ? 'circle.visit_granted' : 'circle.visit_dismissed', req.id, requestId);
    });
    return this.mineOf(ownerId, { visitId: requestIdParam });
  }

  /**
   * Circles you can browse in Discover: ones you're a member of (unless the coordinator turned
   * members browsing off) and ones you hold a pass for.
   */
  private async browsable(db: Db, userId: string, now: Date) {
    const [memberOf, passes] = await Promise.all([
      db.circleMember.findMany({
        where: { userId, status: 'ACTIVE', circle: { membersBrowse: true } },
        include: { circle: { include: { owner: { select: { preferredName: true } }, _count: { select: { members: { where: { status: 'ACTIVE' } } } } } } },
        orderBy: { joinedAt: 'desc' },
      }),
      db.circlePass.findMany({
        where: { seekerId: userId, revokedAt: null, expiresAt: { gt: now } },
        include: { circle: { include: { owner: { select: { preferredName: true } }, _count: { select: { members: { where: { status: 'ACTIVE' } } } } } } },
        orderBy: { grantedAt: 'desc' },
      }),
    ]).then(([m, p]) => {
      // Only circles that are open: before two singles are in, there's nobody to meet.
      const open = (c: { _count: { members: number } }) => c._count.members >= CIRCLE_OPENS_AT;
      return [m.filter((x) => open(x.circle)), p.filter((x) => open(x.circle))] as const;
    });
    type Browsable = { id: string; kind: 'MEMBER' | 'PASS' | 'VISITOR' | 'SISTER'; circle: (typeof passes)[number]['circle']; expiresAt: Date | null };
    const out: Browsable[] = memberOf.map((m) => ({ id: m.id, kind: 'MEMBER', circle: m.circle, expiresAt: null }));
    for (const p of passes) {
      if (!out.some((o) => o.circle.id === p.circleId)) out.push({ id: p.id, kind: p.visitor ? 'VISITOR' : 'PASS', circle: p.circle, expiresAt: p.expiresAt });
    }
    // Sister circles (ADR 0061): through any circle you're an active member of, unless you stepped
    // out. Browsed like a visitor: only members shown to visitors who haven't stepped out either.
    const mineIn = await db.circleMember.findMany({ where: { userId, status: 'ACTIVE', sisterOptOut: false }, select: { circleId: true } });
    for (const s of (await activeSisters(db, mineIn.map((m) => m.circleId), now)).values()) {
      if (s.circle.ownerId === userId || out.some((o) => o.circle.id === s.circle.id)) continue;
      out.push({ id: s.linkId, kind: 'SISTER', circle: s.circle, expiresAt: s.expiresAt });
    }
    return out;
  }

  /**
   * The member's own choices. Being shown in a circle shares their photos and card with the people
   * the recommender lets in, so it needs at least one photo and records photo-sharing consent.
   */
  async updateMembership(
    userId: string,
    circleId: string,
    dto: { showInCircle?: boolean; showToVisitors?: boolean; spotlightOptIn?: boolean; inSisterCircles?: boolean },
    requestId?: string,
  ): Promise<MembershipView[]> {
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `participant:${userId}`);
      const m = await tx.circleMember.findFirst({ where: { circleId, userId, status: 'ACTIVE' } });
      if (!m) throw notFound();
      if (dto.showInCircle === true || dto.spotlightOptIn === true || dto.showToVisitors === true) {
        await this.sharePhotos(tx, userId, requestId);
      }
      await tx.circleMember.update({
        where: { id: m.id },
        data: {
          ...(dto.showInCircle !== undefined ? { showInCircle: dto.showInCircle } : {}),
          ...(dto.showToVisitors !== undefined ? { showToVisitors: dto.showToVisitors } : {}),
          ...(dto.spotlightOptIn !== undefined ? { spotlightOptIn: dto.spotlightOptIn } : {}),
          ...(dto.inSisterCircles !== undefined ? { sisterOptOut: !dto.inSisterCircles } : {}),
        },
      });
      if (dto.showInCircle === false) await this.conversations.settleCircleChats(tx, circleId, userId);
      await this.log(tx, userId, 'circle.membership_updated', m.id, requestId, {
        showInCircle: dto.showInCircle ?? null,
        showToVisitors: dto.showToVisitors ?? null,
        spotlightOptIn: dto.spotlightOptIn ?? null,
        inSisterCircles: dto.inSisterCircles ?? null,
      });
    });
    return this.memberships(userId);
  }

  async leave(userId: string, circleId: string, requestId?: string): Promise<MembershipView[]> {
    await this.prisma.$transaction(async (tx) => {
      const m = await tx.circleMember.findFirst({
        where: { circleId, userId, status: { in: ['ACTIVE', 'REQUESTED', 'INVITED'] } },
      });
      if (!m) throw notFound();
      await this.endMembership(tx, m.id, circleId, userId, 'LEFT');
      await this.log(tx, userId, 'circle.left', m.id, requestId);
      for (const id of await closeEmptyCircles(tx, [circleId])) await this.log(tx, userId, 'circle.closed_empty', id, requestId);
    });
    return this.memberships(userId);
  }

  // ─── Directory ────────────────────────────────────────────────────────────

  /**
   * Recommenders who chose to be listed, busiest first. Sizes and matches are bands; members are
   * never named or counted exactly.
   */
  /**
   * Friends' circles (ADR 0031): listed circles, other than yours and ones you're already in or
   * have asked to join, run by someone you know or where someone you know is shown. "Someone you
   * know" is a recommender whose circle you're in, a member of your own circle, or someone you
   * matched with. Counts only: it never says which friend is where.
   */
  /**
   * Your people: recommenders whose circle you're in, and friends in your own circle. Their
   * circle comes with it when you're in it or it's listed; who is in it only ever shows through
   * a pass (Discover).
   */
  async friends(userId: string, only?: string, now = new Date()): Promise<FriendView[]> {
    const [friendships, inCircles, myCircle, blocks, me] = await Promise.all([
      this.prisma.friendship.findMany({
        where: { status: 'ACCEPTED', OR: [{ lowId: userId }, { highId: userId }] },
        select: { lowId: true, highId: true, acceptedAt: true, createdAt: true },
      }),
      this.prisma.circleMember.findMany({ where: { userId, status: 'ACTIVE' }, select: { circleId: true, circle: { select: { ownerId: true } } } }),
      this.prisma.circleMember.findMany({ where: { status: 'ACTIVE', circle: { ownerId: userId } }, select: { userId: true } }),
      this.prisma.block.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] }, select: { blockerId: true, blockedId: true } }),
      this.prisma.participantProfile.findUnique({ where: { userId }, select: { status: true } }),
    ]);
    // Only singles in matchmaking join or visit circles (ADR 0032, 0048).
    const canJoin = me?.status === 'ACTIVE';
    const blocked = new Set(blocks.flatMap((b) => [b.blockerId, b.blockedId]));
    const since = new Map(friendships.map((f) => [f.lowId === userId ? f.highId : f.lowId, f.acceptedAt ?? f.createdAt]));
    const recommenders = new Set(inCircles.map((m) => m.circle.ownerId));
    const mine = new Set(myCircle.map((m) => m.userId));
    let ids = [...since.keys()].filter((id) => !blocked.has(id));
    if (only) ids = ids.filter((id) => id === only);
    if (!ids.length) return [];
    // Friends who are in the same circle as you (as members).
    const sameCircle = new Set(
      (
        await this.prisma.circleMember.findMany({
          where: { userId: { in: ids }, status: 'ACTIVE', circleId: { in: inCircles.map((m) => m.circleId) } },
          select: { userId: true },
        })
      ).map((m) => m.userId),
    );

    const people = await this.prisma.user.findMany({
      // A friend without a photo isn't listed until they add one (ADR 0069).
      where: { id: { in: ids }, status: 'ACTIVE', ...HAS_FACE },
      select: {
        id: true,
        preferredName: true,
        shareWithFriends: true,
        participantProfile: {
          select: {
            status: true,
            dateOfBirthEncrypted: true,
            state: true,
            area: true,
            bio: true,
            preferences: { select: { interests: true } },
            _count: { select: { photos: true } },
          },
        },
        consents: { where: { type: 'PROFILE_PHOTO_DISCLOSURE', status: 'GRANTED', withdrawnAt: null }, select: { id: true }, take: 1 },
        circles: {
          orderBy: { createdAt: 'asc' },
          include: {
            _count: { select: { members: { where: { status: 'ACTIVE' } } } },
            members: { where: { userId }, select: { status: true, confirms: true, passAskedAt: true, passAskOpen: true } },
            passes: { where: { seekerId: userId, revokedAt: null, expiresAt: { gt: now } }, select: { expiresAt: true }, take: 1 },
            passOffers: { where: { friendId: userId, status: 'PENDING', expiresAt: { gt: now } }, select: { id: true, days: true }, take: 1 },
          },
        },
      },
    });
    // A friend may run several circles (ADR 0033): you see the ones you're part of and the ones
    // they don't keep private, yours first. Circles they're merely a member of are never shown.
    type Owned = (typeof people)[number]['circles'][number];
    const partOf = (c: Owned) => ['ACTIVE', 'REQUESTED', 'INVITED'].includes(c.members[0]?.status ?? '');
    const visible = (cs: Owned[]) => [...cs.filter(partOf), ...cs.filter((c) => !partOf(c) && c.visibility !== 'PRIVATE')];
    const left = people.some((p) => p.circles.some((c) => c.passes.length)) ? new Map((await this.discover(userId, undefined, now, { peek: true })).passes.map((p) => [p.circleId, p.left])) : new Map<string, number>();
    const view = (c: Owned, ownerName: string | null): FriendCircle => {
      const status = c.members[0]?.status;
      const yours = status === 'ACTIVE' ? 'MEMBER' : status === 'REQUESTED' ? 'REQUESTED' : status === 'INVITED' ? 'INVITED' : null;
      // A member's pass, or a visitor's (from a visit or an offer) when you aren't in it.
      const pass = yours === 'MEMBER' || yours === null ? c.passes[0] : undefined;
      return {
        id: c.id,
        name: nameOf(c, ownerName),
        bio: c.bio,
        cover: coverOf(c.cover),
        state: c.state,
        membersBand: band(c._count.members),
        yours,
        confirms: yours === 'INVITED' ? sortConfirms(c.members[0]?.confirms ?? []) : [],
        pass: pass ? { expiresAt: pass.expiresAt.toISOString() } : null,
        passAskedAt: yours === 'MEMBER' && !pass && c.members[0] ? askShown(c.members[0], now) : null,
        left: pass ? (left.get(c.id) ?? 0) : null,
        passOffer: canJoin && yours !== 'MEMBER' && c.passOffers[0] ? { id: c.passOffers[0].id, days: c.passOffers[0].days } : null,
      };
    };

    return people
      .map((p): FriendView => {
        const circles = visible(p.circles).map((c) => view(c, p.preferredName));
        const pp = p.participantProfile;
        const shared = p.shareWithFriends && pp?.status === 'ACTIVE';
        return {
          userId: p.id,
          name: p.preferredName ?? FALLBACK_NAME,
          how: [
            ...(recommenders.has(p.id) ? (['YOUR_RECOMMENDER'] as const) : []),
            ...(mine.has(p.id) ? (['IN_YOUR_CIRCLE'] as const) : []),
            ...(sameCircle.has(p.id) ? (['SAME_CIRCLE'] as const) : []),
          ],
          since: since.get(p.id)!.toISOString(),
          // Every friend listed has a face, and friends always see the main one (ADR 0069).
          photo: true,
          // Friends see who you are, never what you're looking for (ADR 0032).
          profile:
            shared && pp
              ? {
                  age: pp.dateOfBirthEncrypted ? ageOn(this.crypto.decrypt(pp.dateOfBirthEncrypted), now) : null,
                  location: pp.state ? locationLabel(pp.state, (pp.area ?? null) as City | null) : null,
                  bio: pp.bio,
                  interests: ((pp.preferences?.interests ?? []) as InterestKey[]).map((k) => INTERESTS[k]).filter(Boolean),
                  photoCount: p.consents.length ? pp._count.photos : 0,
                }
              : null,
          circle: circles[0] ?? null,
          circles,
          canJoin,
        };
      })
      .sort((a, b) => Number(!!b.circle?.pass) - Number(!!a.circle?.pass) || Number(!!b.circle) - Number(!!a.circle) || a.name.localeCompare(b.name));
  }

  async friend(userId: string, friendId: string): Promise<FriendView> {
    const [f] = await this.friends(userId, friendId);
    if (!f) throw notFound();
    // ADR 0064: can I vouch for them? Shown for every friend, whatever their situation, so it
    // never says whether they're looking. "SENT" whatever became of it, so a decline never shows.
    const [standing, rec] = await Promise.all([
      this.recommenders.mine(userId),
      this.prisma.recommendation.findUnique({ where: { participantId_recommenderId: { participantId: friendId, recommenderId: userId } }, select: { status: true } }),
    ]);
    const recommend = rec && rec.status !== 'REVOKED' ? 'SENT' : standing.canVouch ? 'CAN' : standing.approvalRequired ? 'APPLY' : 'CAN';
    return { ...f, recommend };
  }

  /**
   * Circles your friends coordinate (ADR 0033). Being a member of a circle is never shown to
   * friends: it would quietly say someone is single.
   */
  async network(userId: string): Promise<DirectoryEntry[]> {
    const friends = new Set(await this.friendIds(this.prisma, userId));
    friends.delete(userId);
    if (!friends.size) return [];
    const ids = [...friends];
    const circles = await this.prisma.circle.findMany({
      where: {
        visibility: { in: ['FRIENDS', 'PUBLIC'] },
        owner: { status: 'ACTIVE' },
        members: { none: { userId, status: { in: ['ACTIVE', 'REQUESTED', 'INVITED'] } } },
        ownerId: { in: ids },
      },
      include: {
        owner: { select: { preferredName: true } },
        _count: { select: { members: { where: { status: 'ACTIVE' } } } },
      },
      take: 100,
    });
    return circles
      .filter((c) => c._count.members >= CIRCLE_OPENS_AT)
      .map((c) => ({
        circleId: c.id,
        name: nameOf(c, c.owner.preferredName),
        ownerName: c.owner.preferredName ?? FALLBACK_NAME,
        bio: c.bio,
        state: c.state,
        cover: coverOf(c.cover),
        membersBand: band(c._count.members),
        matchesBand: null,
        yours: null,
        ownerKnown: true,
      }))
      .sort((a, b) => a.ownerName.localeCompare(b.ownerName));
  }

  /**
   * One circle, for its page. Visible on the same terms as the lists that lead to it: you run it,
   * you're part of it (member, asked or invited), it's listed, or a friend runs it and it isn't
   * private. Anything else is a 404, so the page never confirms a private circle exists.
   */
  async summary(userId: string, circleId: string): Promise<DirectoryEntry> {
    const c = await this.prisma.circle.findUnique({
      where: { id: circleId },
      include: {
        owner: { select: { preferredName: true, status: true } },
        _count: { select: { members: { where: { status: 'ACTIVE' } } } },
        members: { where: { userId }, select: { status: true } },
      },
    });
    const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'That circle isn’t available.');
    if (!c) throw notFound();
    const mine = c.members[0]?.status;
    const partOf = mine === 'ACTIVE' || mine === 'REQUESTED' || mine === 'INVITED';
    const ownerActive = c.owner.status === 'ACTIVE';
    const visible =
      c.ownerId === userId ||
      partOf ||
      (ownerActive && c.listed) ||
      (ownerActive && c.visibility !== 'PRIVATE' && (await this.friendIds(this.prisma, userId)).includes(c.ownerId));
    if (!visible) throw notFound();
    const matches = await this.prisma.interest.count({ where: { circleId, proposalId: { not: null } } });
    return {
      circleId: c.id,
      name: nameOf(c, c.owner.preferredName),
      ownerName: c.owner.preferredName ?? FALLBACK_NAME,
      bio: c.bio,
      state: c.state,
      cover: coverOf(c.cover),
      membersBand: band(c._count.members),
      matchesBand: band(matches),
      yours: c.ownerId === userId ? 'OWNER' : mine === 'ACTIVE' ? 'MEMBER' : mine === 'REQUESTED' ? 'REQUESTED' : null,
    };
  }

  async directory(userId: string, state?: NigerianState): Promise<DirectoryEntry[]> {
    const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { reviewDemo: true } });
    const circles = await this.prisma.circle.findMany({
      where: {
        // Real members and the App Store review world never see each other's circles.
        OR: [{ listed: true, owner: { status: 'ACTIVE', reviewDemo: me?.reviewDemo ?? false } }, { ownerId: userId }],
        ...(state ? { state } : {}),
      },
      include: {
        owner: { select: { preferredName: true } },
        _count: { select: { members: { where: { status: 'ACTIVE' } } } },
        members: { where: { userId }, select: { status: true } },
      },
      take: 200,
    });
    const matchCounts = await this.prisma.interest.groupBy({
      by: ['circleId'],
      where: { circleId: { in: circles.map((c) => c.id) }, proposalId: { not: null } },
      _count: { _all: true },
    });
    const matches = new Map(matchCounts.map((m) => [m.circleId, m._count._all]));
    return circles
      .filter((c) => c.ownerId === userId || c._count.members >= CIRCLE_OPENS_AT)
      .map((c) => {
        const mine = c.members[0]?.status;
        return {
          entry: {
            circleId: c.id,
            name: nameOf(c, c.owner.preferredName),
            ownerName: c.owner.preferredName ?? FALLBACK_NAME,
            bio: c.bio,
            state: c.state,
            cover: coverOf(c.cover),
            membersBand: band(c._count.members),
            matchesBand: band(matches.get(c.id) ?? 0),
            yours:
              c.ownerId === userId
                ? ('OWNER' as const)
                : mine === 'ACTIVE'
                  ? ('MEMBER' as const)
                  : mine === 'REQUESTED'
                    ? ('REQUESTED' as const)
                    : null,
          },
          rank: (matches.get(c.id) ?? 0) * 10 + c._count.members,
        };
      })
      .sort((a, b) => b.rank - a.rank)
      .map((x) => x.entry);
  }

  // ─── Discover (a pass holder looking through circles) ─────────────────────

  // ─── Fellow members (ADR 0053) ────────────────────────────────────────────

  /** People you've written to, or who wrote to you, in a circle chat. */
  private async chattedWith(userId: string): Promise<string[]> {
    const rows = await this.prisma.conversation.findMany({
      where: { kind: 'CIRCLE', lastMessageAt: { not: null }, members: { some: { userId } } },
      select: { members: { select: { userId: true } } },
    });
    return rows.flatMap((r) => r.members.map((m) => m.userId).filter((id) => id !== userId));
  }

  /**
   * Who of `candidates` may appear in your circle's member list, and so who you can message there:
   * only the opposite gender (both genders known), never anyone either of you has blocked, and never
   * two people the hidden genotype rule keeps apart (ADR 0038, 0053).
   */
  private async roster(db: Db, userId: string, candidates: string[]): Promise<string[]> {
    if (!candidates.length) return [];
    const [blocks, profiles] = await Promise.all([
      db.block.findMany({
        where: { OR: [{ blockerId: userId, blockedId: { in: candidates } }, { blockedId: userId, blockerId: { in: candidates } }] },
        select: { blockerId: true, blockedId: true },
      }),
      db.participantProfile.findMany({
        where: { userId: { in: [userId, ...candidates] } },
        select: { userId: true, genderEncrypted: true, seekingGenderEncrypted: true },
      }),
    ]);
    const blocked = new Set(blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId)));
    const dec = (v: string | null) => (v ? this.crypto.decrypt(v) : null);
    const g = new Map(profiles.map((p) => [p.userId, { gender: dec(p.genderEncrypted), seeking: dec(p.seekingGenderEncrypted) }]));
    const me = g.get(userId);
    const out: string[] = [];
    for (const c of candidates) {
      if (blocked.has(c)) continue;
      const them = g.get(c);
      if (!me?.gender || !them?.gender || me.gender === them.gender) continue;
      if (!(await this.matching.genotypeFits(db, userId, c))) continue;
      out.push(c);
    }
    return out;
  }

  /**
   * Everyone shown in a circle you're a member of, with where you stand with each: people you
   * haven't answered first (newcomers at the top), then the rest. Never says whether they liked you.
   */
  async people(userId: string, circleId: string, now = new Date()): Promise<CirclePeopleView> {
    const mine = await this.prisma.circleMember.findFirst({
      where: { circleId, userId, status: 'ACTIVE', circle: { membersBrowse: true } },
      include: { circle: { include: { owner: { select: { preferredName: true } } } } },
    });
    if (!mine) throw notFound();
    const ownerName = mine.circle.owner.preferredName ?? FALLBACK_NAME;
    const rows = await this.prisma.circleMember.findMany({
      where: { circleId, status: 'ACTIVE', showInCircle: true, userId: { notIn: [userId, mine.circle.ownerId] } },
      select: { userId: true, vouch: true, joinedAt: true, quietEntrance: true },
      orderBy: { joinedAt: 'desc' },
    });
    const allowed = new Set(await this.roster(this.prisma, userId, rows.map((r) => r.userId)));
    const shown = rows.filter((r) => allowed.has(r.userId));
    const ids = shown.map((r) => r.userId);
    const [sent, chats, eligible] = await Promise.all([
      this.prisma.interest.findMany({ where: { fromId: userId, toId: { in: ids } }, select: { toId: true, status: true } }),
      this.prisma.conversation.findMany({
        where: { kind: { in: ['MATCH', 'CIRCLE'] }, status: 'OPEN', AND: [{ members: { some: { userId } } }, { members: { some: { userId: { in: ids } } } }] },
        select: { id: true, kind: true, lastMessageAt: true, members: { select: { userId: true } } },
      }),
      this.eligibleFor(this.prisma, userId, ids, now).then((x) => new Set(x)),
    ]);
    const interest = new Map(sent.map((i) => [i.toId, i.status]));
    const chatWith = new Map<string, { id: string; kind: string; written: boolean }>();
    for (const c of chats) {
      const other = c.members.find((m) => m.userId !== userId)?.userId;
      if (!other) continue;
      const prev = chatWith.get(other);
      // A match chat wins over a circle chat.
      if (!prev || c.kind === 'MATCH') chatWith.set(other, { id: c.id, kind: c.kind, written: !!c.lastMessageAt });
    }
    const cards = new Map(
      (
        await this.cards(
          shown.map((m) => ({ userId: m.userId, circleId, vouch: m.vouch, ownerName, newcomer: isNewcomer(m, now) })),
          now,
        )
      ).map((c) => [c.userId, c]),
    );
    const ORDER: Record<CircleMemberState, number> = { NEW: 0, INTERESTED: 1, CHATTING: 2, MATCHED: 3, NOT_NOW: 4 };
    const members: CircleMemberEntry[] = shown.flatMap((m) => {
      const card = cards.get(m.userId);
      if (!card) return [];
      const chat = chatWith.get(m.userId);
      const said = interest.get(m.userId);
      const state: CircleMemberState =
        chat?.kind === 'MATCH' ? 'MATCHED' : chat?.written ? 'CHATTING' : said === 'PASSED' ? 'NOT_NOW' : said ? 'INTERESTED' : 'NEW';
      return [{ card, state, conversationId: chat?.id ?? null, canLike: state === 'NEW' && eligible.has(m.userId) }];
    });
    members.sort((a, b) => ORDER[a.state] - ORDER[b.state] || Number(!!b.card.newcomer) - Number(!!a.card.newcomer));
    return {
      circleId,
      name: nameOf(mine.circle, ownerName),
      members,
      fresh: members.filter((m) => m.canLike).length,
    };
  }

  /**
   * Message a fellow member (ADR 0053): both must be shown in this circle you share, neither has
   * blocked the other, and no hidden rule keeps you apart. An open match chat is used if you have
   * one. Anything else is a 404, so this never says who is in a circle.
   */
  async messageMember(userId: string, circleId: string, memberId: string, requestId?: string): Promise<{ conversationId: string }> {
    if (memberId === userId) throw notFound();
    const conversationId = await this.prisma.$transaction(async (tx) => {
      if (!(await this.conversations.bothShown(tx, circleId, userId, memberId))) throw notFound();
      if (!(await this.roster(tx, userId, [memberId])).length) throw notFound();
      const match = await tx.conversation.findFirst({
        where: { kind: 'MATCH', status: 'OPEN', AND: [{ members: { some: { userId } } }, { members: { some: { userId: memberId } } }] },
        select: { id: true },
      });
      if (match) return match.id;
      const id = await this.conversations.openCircleChat(tx, circleId, userId, memberId);
      await this.log(tx, userId, 'circle.chat_opened', id, requestId);
      return id;
    });
    return { conversationId };
  }

  /**
   * People in the circles you hold a pass for; `only` limits the cards to one of them. `peek`
   * (internal callers that only read counts or rank) leaves out likers and second looks, so a
   * second look is spent only when it is really shown.
   */
  async discover(userId: string, only?: string, now = new Date(), opts: { peek?: boolean } = {}): Promise<DiscoverView> {
    const circles = await this.browsable(this.prisma, userId, now);
    const interestsLeft =
      Math.max(0, (await this.plus.interestsPerDay(userId, now)) - (await this.sentToday(this.prisma, userId, now))) + (await this.plus.bonusLeft(userId));
    const founding = await this.launch.foundingFor(userId);
    const view = {
      founding,
      passes: circles.map((c) => ({
        id: c.id,
        kind: c.kind,
        circleId: c.circle.id,
        circleName: nameOf(c.circle, c.circle.owner.preferredName),
        ownerName: c.circle.owner.preferredName ?? FALLBACK_NAME,
        cover: coverOf(c.circle.cover),
        expiresAt: c.expiresAt?.toISOString() ?? null,
        left: 0,
      })),
      circleId: only && circles.some((c) => c.circle.id === only) ? only : null,
      cards: [] as PersonCard[],
      interestsLeft,
      open: await this.matching.isOpen(this.prisma, userId, now),
    };
    // ADR 0065: the one-time Plus trial starts the first time someone who can be seen opens Discover.
    // Not during Founding Circles (ADR 0083): the week would run out before there's a pool to see.
    if (!founding) await this.plus.startTrialIfEligible(userId, view.open || circles.some((c) => c.kind === 'MEMBER'), now).catch(() => undefined);
    if (!circles.length) {
      if (view.open) view.cards = await this.openCards(userId, new Set(), now);
      if (!opts.peek) view.cards = await this.withLikesAndSecondLooks(userId, view.cards, [], view.open, null, now);
      if (!opts.peek) view.cards = await this.withActivity(userId, view.cards, now);
      if (!opts.peek) void this.plusStats.recordViews(view.cards.map((c) => c.userId), now).catch(() => undefined);
      return view;
    }

    const members = await this.prisma.circleMember.findMany({
      where: {
        circleId: { in: circles.map((c) => c.circle.id) },
        status: 'ACTIVE',
        showInCircle: true,
        userId: { not: userId },
      },
      select: { userId: true, circleId: true, vouch: true, joinedAt: true, quietEntrance: true, showToVisitors: true, sisterOptOut: true },
    });
    const visiting = new Set(circles.filter((c) => c.kind === 'VISITOR' || c.kind === 'SISTER').map((c) => c.circle.id));
    const sisters = new Set(circles.filter((c) => c.kind === 'SISTER').map((c) => c.circle.id));
    const seen = new Set(
      (
        await this.prisma.interest.findMany({
          where: { OR: [{ fromId: userId }, { toId: userId }] },
          select: { fromId: true, toId: true },
        })
      ).map((i) => (i.fromId === userId ? i.toId : i.fromId)),
    );
    // Someone you've already written to in a circle chat doesn't come round again (ADR 0053).
    for (const id of await this.chattedWith(userId)) seen.add(id);
    const owners = new Set(circles.map((c) => c.circle.ownerId));
    const ownerName = new Map(circles.map((c) => [c.circle.id, c.circle.owner.preferredName ?? FALLBACK_NAME]));
    const open = members.filter(
      (m) =>
        !seen.has(m.userId) &&
        !owners.has(m.userId) &&
        (!visiting.has(m.circleId) || m.showToVisitors) &&
        (!sisters.has(m.circleId) || !m.sisterOptOut),
    );
    const passed = new Set(await this.eligibleFor(this.prisma, userId, [...new Set(open.map((m) => m.userId))], now));
    // ADR 0065: others' Private Mode and the viewer's trust filters (only ever removes people).
    const eligible = await this.audience.filter(this.prisma, userId, open.filter((m) => passed.has(m.userId)).map((m) => ({ userId: m.userId, circleId: m.circleId })), now);
    for (const p of view.passes) p.left = open.filter((m) => m.circleId === p.circleId && eligible.has(m.userId)).length;
    // A circle you're in and have been all the way through isn't offered on Discover: its members
    // are on the circle's own page (ADR 0053). Passes stay, they have a clock.
    view.passes = view.passes.filter((p) => p.kind !== 'MEMBER' || p.left > 0 || p.circleId === view.circleId);
    // Newcomers first (ADR 0032), newest first; then everyone else as before.
    open.sort((a, b) => {
      const na = isNewcomer(a, now);
      const nb = isNewcomer(b, now);
      if (na !== nb) return na ? -1 : 1;
      return na ? b.joinedAt!.getTime() - a.joinedAt!.getTime() : 0;
    });
    const sources = new Map<string, Source>();
    for (const m of open) {
      if (!eligible.has(m.userId) || (view.circleId && m.circleId !== view.circleId)) continue;
      // One card per person even if they are in several of the circles.
      if (sources.has(m.userId)) continue;
      sources.set(m.userId, {
        userId: m.userId,
        circleId: m.circleId,
        vouch: m.vouch,
        ownerName: ownerName.get(m.circleId)!,
        newcomer: isNewcomer(m, now),
      });
    }
    const picked = [...sources.values()].slice(0, DISCOVER_PAGE);
    view.cards = await this.cards(picked, now);
    // Then open singles (ADR 0034), unless the view is limited to one circle.
    if (view.open && !view.circleId && view.cards.length < DISCOVER_PAGE) {
      const skip = new Set([...seen, ...sources.keys()]);
      view.cards.push(...(await this.openCards(userId, skip, now)).slice(0, DISCOVER_PAGE - view.cards.length));
    }
    if (!opts.peek) {
      // Everyone you could be shown here right now, answered or not (for second looks).
      const reachable: Source[] = members
        .filter(
          (m) =>
            !owners.has(m.userId) &&
            (!visiting.has(m.circleId) || m.showToVisitors) &&
            (!sisters.has(m.circleId) || !m.sisterOptOut) &&
            (!view.circleId || m.circleId === view.circleId),
        )
        .map((m) => ({ userId: m.userId, circleId: m.circleId, vouch: m.vouch, ownerName: ownerName.get(m.circleId)! }));
      view.cards = await this.withLikesAndSecondLooks(userId, view.cards, reachable, view.open, view.circleId, now);
    }
    if (!opts.peek) view.cards = await this.withActivity(userId, view.cards, now);
    if (!opts.peek) void this.plusStats.recordViews(view.cards.map((c) => c.userId), now).catch(() => undefined);
    return view;
  }

  // ─── Active recently (ADR 0081) ───────────────────────────────────────────

  async activitySettings(userId: string): Promise<ActivitySettings> {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { showActivity: true } });
    return { show: u.showActivity };
  }

  async setActivitySettings(userId: string, show: boolean): Promise<ActivitySettings> {
    await this.prisma.user.update({ where: { id: userId }, data: { showActivity: show } });
    return { show };
  }

  /**
   * "Active today" (last 24 hours) or "Active this week" (last 7 days) on cards already in front of
   * this viewer, from when each person last used the app. Two-way: nothing if either hides it.
   * Never a live dot, never a time.
   */
  private async withActivity(viewerId: string, cards: PersonCard[], now: Date): Promise<PersonCard[]> {
    if (!cards.length) return cards;
    const me = await this.prisma.user.findUnique({ where: { id: viewerId }, select: { showActivity: true } });
    if (!me?.showActivity) return cards.map((c) => ({ ...c, active: null }));
    const ids = cards.map((c) => c.userId);
    const shown = new Set(
      (await this.prisma.user.findMany({ where: { id: { in: ids }, showActivity: true }, select: { id: true } })).map((u) => u.id),
    );
    const weekAgo = new Date(now.getTime() - 7 * DAY);
    const last = await this.prisma.session.groupBy({
      by: ['userId'],
      where: { userId: { in: [...shown] }, lastSeenAt: { gt: weekAgo } },
      _max: { lastSeenAt: true },
    });
    const seen = new Map(last.map((r) => [r.userId, r._max.lastSeenAt]));
    return cards.map((c) => {
      const at = seen.get(c.userId);
      return { ...c, active: !at ? null : at.getTime() > now.getTime() - DAY ? 'TODAY' : 'WEEK' };
    });
  }

  /**
   * The best fit for `userId` among the people they can see in `circleId` right now (the same
   * cards Discover would show them: shown in the circle, every hard rule met, not yet answered).
   * Null when there's nobody, or the circle isn't one they can browse.
   */
  async bestFit(userId: string, circleId: string, now = new Date()): Promise<BestFit | null> {
    const view = await this.discover(userId, circleId, now, { peek: true });
    if (view.circleId !== circleId) return null;
    const cards = view.cards.filter((c) => c.circleId === circleId);
    if (!cards.length) return null;
    const ranked = await this.matching.rank(this.prisma, userId, cards.map((c) => c.userId), now);
    const top = ranked[0];
    if (!top) return null;
    return { card: cards.find((c) => c.userId === top.id)!, reasons: top.reasons.slice(0, 3), others: cards.length - 1 };
  }

  /** Open singles who fit, best fit first, minus anyone already answered (ADR 0034). */
  private async openCards(userId: string, skip: Set<string>, now: Date): Promise<PersonCard[]> {
    const ids = await this.matching.openCandidates(this.prisma, userId, now);
    if (!ids.length) return [];
    const answered = new Set(
      (
        await this.prisma.interest.findMany({
          where: { OR: [{ fromId: userId, toId: { in: ids } }, { toId: userId, fromId: { in: ids } }] },
          select: { fromId: true, toId: true },
        })
      ).map((i) => (i.fromId === userId ? i.toId : i.fromId)),
    );
    const fresh = ids.filter((id) => !skip.has(id) && !answered.has(id)).slice(0, DISCOVER_PAGE * 2);
    // Never alongside an open introduction between the two.
    const passed = await this.eligibleFor(this.prisma, userId, fresh, now, { travel: true });
    const eligible = await this.audience.filter(this.prisma, userId, passed.map((id) => ({ userId: id, circleId: null })), now);
    const picked = fresh.filter((id) => eligible.has(id)).slice(0, DISCOVER_PAGE);
    return this.cards(picked.map((id) => ({ userId: id, circleId: null, vouch: null, ownerName: '' })), now);
  }

  /** "Interested" or "Not now" on a card from a pass. */
  async act(
    userId: string,
    subjectId: string,
    circleId: string | null,
    action: 'INTERESTED' | 'NOT_NOW',
    requestId?: string,
    like?: Like,
  ): Promise<InterestResult> {
    if (!circleId) return this.actOpen(userId, subjectId, action, requestId, like);
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      // The daily cap counts all of a sender's interests, so serialise per sender (before the
      // pair lock, always in this order); otherwise parallel taps on different people all pass it.
      await lockKey(tx, `interest-sender:${userId}`);
      await lockKey(tx, `interest:${pairKey(userId, subjectId)}`);
      const access = (await this.browsable(tx, userId, now)).find((c) => c.circle.id === circleId);
      const shown = await tx.circleMember.count({
        where: {
          circleId,
          userId: subjectId,
          status: 'ACTIVE',
          showInCircle: true,
          ...(access?.kind === 'VISITOR' || access?.kind === 'SISTER' ? { showToVisitors: true } : {}),
          ...(access?.kind === 'SISTER' ? { sisterOptOut: false } : {}),
        },
      });
      const liker = await this.likeWaiting(tx, userId, subjectId, now);
      if (liker) return this.answerLike(tx, userId, liker, action === 'INTERESTED', now, requestId);
      if (!access || !shown || subjectId === access.circle.ownerId) throw notFound();
      if (!this.mayAnswer(await tx.interest.findUnique({ where: { fromId_toId: { fromId: userId, toId: subjectId } } }), action)) {
        return { matched: false, proposalId: null, conversationId: null };
      }
      if (action === 'NOT_NOW') {
        await tx.interest.create({
          data: { fromId: userId, toId: subjectId, circleId, source: 'PASS', status: 'PASSED', expiresAt: now },
        });
        return { matched: false, proposalId: null, conversationId: null };
      }
      // The day's own first, then any extra earned by bringing a friend (ADR 0071).
      if ((await this.sentToday(tx, userId, now)) >= (await this.plus.interestsPerDay(userId, now)) && !(await this.plus.spendBonus(tx, userId))) {
        throw conflict('DAILY_LIMIT', "That's all for today. Take your time — more tomorrow.");
      }
      if (!(await this.eligibleFor(tx, userId, [subjectId], now)).length) throw notFound();
      await this.sharePhotos(tx, userId, requestId);
      const liked = await this.checkLike(tx, subjectId, like);
      const res = await this.sendInterest(tx, userId, subjectId, circleId, 'PASS', now, access.circle.ownerId, liked);
      await this.log(tx, userId, 'interest.sent', subjectId, requestId);
      return res ?? { matched: false, proposalId: null, conversationId: null };
    });
  }

  /** "Interested" or "Not now" on an open single (ADR 0034): both must still be open and a fit. */
  private async actOpen(userId: string, subjectId: string, action: 'INTERESTED' | 'NOT_NOW', requestId?: string, like?: Like): Promise<InterestResult> {
    const now = new Date();
    const none: InterestResult = { matched: false, proposalId: null, conversationId: null };
    return this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `interest-sender:${userId}`); // daily cap, as in act()
      await lockKey(tx, `interest:${pairKey(userId, subjectId)}`);
      const liker = await this.likeWaiting(tx, userId, subjectId, now);
      if (liker) return this.answerLike(tx, userId, liker, action === 'INTERESTED', now, requestId);
      if (!(await this.matching.openPair(tx, userId, subjectId, now))) throw notFound();
      // ADR 0065: Private Mode and the viewer's trust filters hold here too (same 404 as any non-fit).
      if (!(await this.audience.filter(tx, userId, [{ userId: subjectId, circleId: null }], now)).has(subjectId)) throw notFound();
      if (!this.mayAnswer(await tx.interest.findUnique({ where: { fromId_toId: { fromId: userId, toId: subjectId } } }), action)) return none;
      if (action === 'NOT_NOW') {
        await tx.interest.create({ data: { fromId: userId, toId: subjectId, circleId: null, source: 'OPEN', status: 'PASSED', expiresAt: now } });
        return none;
      }
      // The day's own first, then any extra earned by bringing a friend (ADR 0071).
      if ((await this.sentToday(tx, userId, now)) >= (await this.plus.interestsPerDay(userId, now)) && !(await this.plus.spendBonus(tx, userId))) {
        throw conflict('DAILY_LIMIT', "That's all for today. Take your time — more tomorrow.");
      }
      if (!(await this.eligibleFor(tx, userId, [subjectId], now, { travel: true })).length) throw notFound();
      await this.sharePhotos(tx, userId, requestId);
      const liked = await this.checkLike(tx, subjectId, like);
      const res = await this.sendInterest(tx, userId, subjectId, null, 'OPEN', now, null, liked);
      await this.log(tx, userId, 'interest.sent', subjectId, requestId, { source: 'OPEN' });
      return res ?? none;
    });
  }

  /**
   * Second thoughts: people you said "Not now" to recently, still in a circle you hold a pass
   * for, shown and a fit. Newest first. Only you ever see this list.
   */
  async notNows(userId: string, now = new Date()): Promise<PersonCard[]> {
    await this.plus.require(userId, 'UNDO', now);
    const since = new Date(now.getTime() - UNDO_NOT_NOW_HOURS * 3_600_000);
    const browse = await this.browsable(this.prisma, userId, now);
    const visiting = new Set(browse.filter((c) => c.kind === 'VISITOR').map((c) => c.circle.id));
    const rows = await this.prisma.interest.findMany({
      where: {
        fromId: userId,
        status: 'PASSED',
        createdAt: { gt: since },
        OR: [{ circleId: { in: browse.map((c) => c.circle.id) } }, { circleId: null, source: 'OPEN' }],
      },
      include: { circle: { include: { owner: { select: { preferredName: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    if (!rows.length) return [];
    const inCircles = rows.filter((r) => r.circleId);
    const members = !inCircles.length ? [] : await this.prisma.circleMember.findMany({
      where: {
        OR: inCircles.map((r) => ({
          circleId: r.circleId!,
          userId: r.toId,
          status: 'ACTIVE' as const,
          showInCircle: true,
          ...(visiting.has(r.circleId!) ? { showToVisitors: true } : {}),
        })),
      },
      select: { circleId: true, userId: true, vouch: true },
    });
    const openIds = new Set(rows.some((r) => !r.circleId) ? await this.matching.openCandidates(this.prisma, userId, now) : []);
    const shown = rows.filter((r) => (r.circleId ? members.some((m) => m.circleId === r.circleId && m.userId === r.toId) : openIds.has(r.toId)));
    const eligible = new Set(await this.eligibleFor(this.prisma, userId, shown.map((r) => r.toId), now, { travel: true }));
    const picked = shown
      .filter((r) => eligible.has(r.toId))
      .map((r) => ({
        userId: r.toId,
        circleId: r.circleId,
        vouch: members.find((m) => m.circleId === r.circleId && m.userId === r.toId)?.vouch ?? null,
        ownerName: r.circle?.owner.preferredName ?? '',
      }));
    return this.cards(picked, now);
  }

  /** Take back a recent "Not now": the person shows up in Discover again. Nobody is told. */
  async undoNotNow(userId: string, subjectId: string, requestId?: string): Promise<void> {
    await this.plus.require(userId, 'UNDO');
    const since = new Date(Date.now() - UNDO_NOT_NOW_HOURS * 3_600_000);
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `interest:${pairKey(userId, subjectId)}`);
      const { count } = await tx.interest.deleteMany({
        where: { fromId: userId, toId: subjectId, status: 'PASSED', createdAt: { gt: since } },
      });
      if (!count) throw notFound();
      await this.log(tx, userId, 'interest.not_now_undone', subjectId, requestId);
    });
  }

  /**
   * Pending "Interested" in `userId` that still pass every hard rule, newest first: the one filter
   * behind the Likes list, its count and the likers free members meet in Discover (ADR 0065).
   */
  private async waitingOn(userId: string, now: Date) {
    const rows = await this.prisma.interest.findMany({
      where: { toId: userId, status: 'PENDING', expiresAt: { gt: now } },
      include: { circle: { include: { owner: { select: { preferredName: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    if (!rows.length) return rows;
    // An interest sent before either changed an answer (genotype, age range …) no longer shows.
    const still = new Set(await this.eligibleFor(this.prisma, userId, [...new Set(rows.map((r) => r.fromId))], now, { travel: true }));
    return rows.filter((r) => still.has(r.fromId));
  }

  /** How many people are waiting on you, for everyone; the list itself is Plus (ADR 0065 §1). */
  async likesSummary(userId: string, now = new Date()): Promise<LikesSummary> {
    const [rows, unlocked] = await Promise.all([this.waitingOn(userId, now), this.plus.has(userId, now)]);
    return { count: rows.length, unlocked };
  }

  /**
   * The home-screen widget's picture (ADR 0073): the newest person waiting on you, shrunk to a
   * 16 pixels across and enlarged again: you can tell it's a person, never who. Never sharp,
   * for anyone (a home screen is seen by others), and never a name. 404 when nobody is waiting.
   */
  async likeTeaser(userId: string, now = new Date()): Promise<Buffer> {
    const [newest] = await this.waitingOn(userId, now);
    if (!newest) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
    const photo = await this.prisma.profilePhoto.findFirst({
      where: { userId: newest.fromId },
      orderBy: { position: 'asc' },
      select: { position: true, dataEncrypted: true, updatedAt: true },
    });
    if (!photo) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
    const key = `${newest.fromId}:${photo.position}:${photo.updatedAt.getTime()}`;
    const cached = this.likeTeasers.get(key);
    if (cached) return cached;
    // 16 pixels across (Best Fit uses 10): a person, their colours and shape, never who.
    const out = blurredTeaser(Buffer.from(this.crypto.decrypt(photo.dataEncrypted), 'base64'), 16, 96);
    if (this.likeTeasers.size >= 200) this.likeTeasers.delete(this.likeTeasers.keys().next().value!);
    this.likeTeasers.set(key, out);
    return out;
  }

  private readonly likeTeasers = new Map<string, Buffer>();

  /** The Likes list is Plus (ADR 0065 §2.1); answering a like stays free. */
  async likes(userId: string, now = new Date()): Promise<IncomingInterest[]> {
    await this.plus.require(userId, 'LIKES', now);
    return this.incoming(userId, now);
  }

  /** "Interested" in people who are waiting on you. */
  async incoming(userId: string, now = new Date()): Promise<IncomingInterest[]> {
    const rows = await this.waitingOn(userId, now);
    if (!rows.length) return [];
    const viaCircle = rows.filter((r) => r.circleId);
    const vouches = !viaCircle.length ? [] : await this.prisma.circleMember.findMany({
      where: { OR: viaCircle.map((r) => ({ circleId: r.circleId!, userId: r.fromId })) },
      select: { circleId: true, userId: true, vouch: true },
    });
    const vouchOf = (r: (typeof rows)[number]) =>
      vouches.find((v) => v.circleId === r.circleId && v.userId === r.fromId)?.vouch ?? null;
    const cards = await this.cards(
      rows.map((r) => ({
        userId: r.fromId,
        circleId: r.circleId,
        vouch: vouchOf(r),
        ownerName: r.circle ? (r.circle.owner.preferredName ?? FALLBACK_NAME) : '',
      })),
      now,
    );
    const byUser = new Map(cards.map((c) => [c.userId, c]));
    const mine = new Map(
      (await this.prisma.profilePrompt.findMany({ where: { userId }, select: { prompt: true, answer: true } })).map((p) => [p.prompt, p.answer]),
    );
    return rows.flatMap((r) => {
      const person = byUser.get(r.fromId);
      if (!person) return [];
      const target = parseLikeTarget(r.likedTarget);
      // A like on a prompt shows your answer back to you, so you know what they meant.
      const answer = target?.kind === 'PROMPT' ? (mine.get(target.prompt) ?? null) : null;
      return [{
        id: r.id,
        person,
        liked: target && (target.kind === 'PHOTO' || answer) ? { target, answer } : null,
        comment: r.commentEncrypted ? this.crypto.decrypt(r.commentEncrypted) : null,
        source: r.source,
        circleName: r.circle ? nameOf(r.circle, r.circle.owner.preferredName) : OPEN_LABEL,
        createdAt: r.createdAt.toISOString(),
      }];
    });
  }

  async respond(userId: string, interestId: string, accept: boolean, requestId?: string): Promise<InterestResult> {
    const now = new Date();
    const found = await this.prisma.interest.findFirst({ where: { id: interestId, toId: userId } });
    if (!found) throw notFound();
    return this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `interest:${pairKey(found.fromId, userId)}`);
      const i = await tx.interest.findFirst({
        where: { id: interestId, toId: userId, status: 'PENDING', expiresAt: { gt: now } },
        include: { circle: { select: { ownerId: true } } },
      });
      if (!i) throw conflict('INTEREST_CLOSED', 'This has ended.');
      return this.answerLike(tx, userId, i, accept, now, requestId);
    });
  }

  /** A pending "Interested" from `fromId` to `userId`, if one is waiting. */
  private async likeWaiting(tx: Db, userId: string, fromId: string, now: Date) {
    const mine = await tx.interest.findUnique({ where: { fromId_toId: { fromId: userId, toId: fromId } }, select: { id: true } });
    if (mine) return null;
    return tx.interest.findFirst({
      where: { fromId, toId: userId, status: 'PENDING', expiresAt: { gt: now } },
      include: { circle: { select: { ownerId: true } } },
    });
  }

  /**
   * Answer someone's "Interested", from the Likes list or from their card in Discover (free
   * members meet likers there, ADR 0065). Yes makes the match; "Not now" quietly declines it and
   * is never shown to them. Replying is free, so it doesn't count towards the daily limit.
   */
  private async answerLike(
    tx: Db,
    userId: string,
    i: { id: string; fromId: string; circleId: string | null; circle: { ownerId: string } | null },
    accept: boolean,
    now: Date,
    requestId?: string,
  ): Promise<InterestResult> {
    if (!accept) {
      await tx.interest.update({ where: { id: i.id }, data: { status: 'DECLINED', respondedAt: now } });
      await this.log(tx, userId, 'interest.declined', i.id, requestId);
      return { matched: false, proposalId: null, conversationId: null };
    }
    if (!(await this.eligibleFor(tx, userId, [i.fromId], now, { travel: !i.circleId })).length) {
      // Something changed (a block, a preference, they left). Quietly end it.
      await tx.interest.update({ where: { id: i.id }, data: { status: 'EXPIRED', respondedAt: now } });
      throw conflict('INTEREST_CLOSED', 'This has ended.');
    }
    const res = await this.match(tx, i.id, i.fromId, userId, i.circle?.ownerId ?? null, now, requestId);
    await this.log(tx, userId, 'interest.accepted', i.id, requestId);
    return res;
  }

  /**
   * Whether `mine` (your earlier answer to this person, if any) leaves room for this one: none
   * yet, or a second look (ADR 0065) you now say "Interested" to.
   */
  private mayAnswer(mine: { status: string; secondLookAt: Date | null } | null, action: 'INTERESTED' | 'NOT_NOW'): boolean {
    return !mine || (action === 'INTERESTED' && mine.status === 'PASSED' && !!mine.secondLookAt);
  }

  /**
   * ADR 0065. Free members meet the people waiting on them first, as ordinary cards (no mark: the
   * list is the Plus part), so every like can still become a match. Plus members have the list,
   * and instead get a second look: someone they said "Not now" to over 30 days ago, back once.
   */
  private async withLikesAndSecondLooks(
    userId: string,
    cards: PersonCard[],
    reachable: Source[],
    openPool: boolean,
    circleId: string | null,
    now: Date,
  ): Promise<PersonCard[]> {
    const front = (await this.plus.has(userId, now))
      ? await this.secondLooks(userId, reachable, openPool && !circleId, now)
      : await this.likerCards(userId, circleId, now);
    if (!front.length) return cards;
    const ids = new Set(front.map((c) => c.userId));
    return [...front, ...cards.filter((c) => !ids.has(c.userId))].slice(0, DISCOVER_PAGE);
  }

  private async likerCards(userId: string, circleId: string | null, now: Date): Promise<PersonCard[]> {
    let rows = await this.waitingOn(userId, now);
    if (circleId) rows = rows.filter((r) => r.circleId === circleId);
    if (!rows.length) return [];
    const answered = new Set(
      (await this.prisma.interest.findMany({ where: { fromId: userId, toId: { in: rows.map((r) => r.fromId) } }, select: { toId: true } })).map((r) => r.toId),
    );
    rows = rows.filter((r) => !answered.has(r.fromId)).slice(0, DISCOVER_PAGE);
    if (!rows.length) return [];
    const viaCircle = rows.filter((r) => r.circleId);
    const vouches = !viaCircle.length ? [] : await this.prisma.circleMember.findMany({
      where: { OR: viaCircle.map((r) => ({ circleId: r.circleId!, userId: r.fromId })) },
      select: { circleId: true, userId: true, vouch: true },
    });
    return this.cards(
      rows.map((r) => ({
        userId: r.fromId,
        circleId: r.circleId,
        vouch: vouches.find((v) => v.circleId === r.circleId && v.userId === r.fromId)?.vouch ?? null,
        ownerName: r.circle ? (r.circle.owner.preferredName ?? FALLBACK_NAME) : '',
      })),
      now,
    );
  }

  private async secondLooks(userId: string, reachable: Source[], openPool: boolean, now: Date): Promise<PersonCard[]> {
    const rows = await this.prisma.interest.findMany({
      where: { fromId: userId, status: 'PASSED', secondLookAt: null, createdAt: { lt: new Date(now.getTime() - SECOND_LOOK_AFTER_DAYS * DAY) } },
      select: { id: true, toId: true },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });
    if (!rows.length) return [];
    const viaCircle = new Map<string, Source>();
    for (const s of reachable) if (!viaCircle.has(s.userId)) viaCircle.set(s.userId, s);
    const openIds = new Set(openPool && rows.some((r) => !viaCircle.has(r.toId)) ? await this.matching.openCandidates(this.prisma, userId, now) : []);
    const chatted = new Set(await this.chattedWith(userId));
    const found = rows.filter((r) => (viaCircle.has(r.toId) || openIds.has(r.toId)) && !chatted.has(r.toId));
    // Circle cards by the circle's rules; open singles with the Travel Mode place too (ADR 0065 §2.5).
    const passed = new Set([
      ...(await this.eligibleFor(this.prisma, userId, found.filter((r) => viaCircle.has(r.toId)).map((r) => r.toId), now)),
      ...(await this.eligibleFor(this.prisma, userId, found.filter((r) => !viaCircle.has(r.toId)).map((r) => r.toId), now, { travel: true })),
    ]);
    const eligible = await this.audience.filter(
      this.prisma,
      userId,
      found.filter((r) => passed.has(r.toId)).map((r) => ({ userId: r.toId, circleId: viaCircle.get(r.toId)?.circleId ?? null })),
      now,
    );
    const picked = found.filter((r) => eligible.has(r.toId)).slice(0, SECOND_LOOKS_PER_VISIT);
    if (!picked.length) return [];
    // Spent as it is shown: never again after this.
    await this.prisma.interest.updateMany({ where: { id: { in: picked.map((r) => r.id) }, secondLookAt: null }, data: { secondLookAt: now } });
    const cards = await this.cards(picked.map((r) => viaCircle.get(r.toId) ?? { userId: r.toId, circleId: null, vouch: null, ownerName: '' }), now);
    return cards.map((c) => ({ ...c, secondLook: true }));
  }

  // ─── Internals ────────────────────────────────────────────────────────────

  /**
   * Being shown in a circle, saying "Interested" or agreeing to a Spotlight shows your card and
   * photos to someone, so it needs a complete profile and a photo, and records photo-sharing
   * consent (the apps say so beside the button).
   */
  private async sharePhotos(tx: Db, userId: string, requestId?: string) {
    const profile = await tx.participantProfile.findUnique({
      where: { userId },
      select: { status: true, _count: { select: { photos: true } } },
    });
    if (profile?.status !== 'ACTIVE') throw conflict('PROFILE_INCOMPLETE', 'Finish your profile first.');
    if (!profile._count.photos) throw conflict('PHOTO_REQUIRED', 'Add a photo first.');
    await tx.disclosurePermission.upsert({
      where: { userId_field: { userId, field: 'PHOTO' } },
      create: { userId, field: 'PHOTO', level: 'AFTER_MUTUAL' },
      update: { level: 'AFTER_MUTUAL' },
    });
    await this.consent.grant(tx, userId, 'PROFILE_PHOTO_DISCLOSURE', 'WEB_SETTINGS', requestId);
  }

  private async sentToday(db: Db, userId: string, now: Date): Promise<number> {
    return db.interest.count({
      where: {
        fromId: userId,
        source: 'PASS',
        status: { not: 'PASSED' },
        createdAt: { gt: new Date(now.getTime() - DAY) },
      },
    });
  }

  /**
   * Sends one "Interested" from `fromId` to `toId`, or matches straight away if `toId` is already
   * waiting on `fromId`. Returns null when an interest between them already exists.
   */
  /**
   * A like on something specific (ADR 0046): one of their photos they show, or one of their
   * prompt answers, with an optional short comment. Anything that isn't theirs is refused.
   */
  private async checkLike(tx: Db, subjectId: string, like?: Like): Promise<{ likedTarget: string; commentEncrypted: string | null } | null> {
    if (!like?.target) {
      if (like?.comment?.trim()) throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Choose a photo or an answer to comment on.');
      return null;
    }
    const t: LikeTarget | null = parseLikeTarget(like.target);
    const exists = !t
      ? false
      : t.kind === 'PHOTO'
        ? (await tx.profilePhoto.count({ where: { profile: { userId: subjectId }, position: t.position } })) > 0
        : (await tx.profilePrompt.count({ where: { userId: subjectId, prompt: t.prompt } })) > 0;
    if (!exists) throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'That isn’t on their profile any more.');
    const comment = cleanText(like.comment ?? '');
    return { likedTarget: like.target, commentEncrypted: comment ? this.crypto.encrypt(comment) : null };
  }

  private async sendInterest(
    tx: Db,
    fromId: string,
    toId: string,
    circleId: string | null,
    source: 'PASS' | 'SPOTLIGHT' | 'OPEN',
    now: Date,
    ownerId: string | null,
    liked: { likedTarget: string; commentEncrypted: string | null } | null = null,
  ): Promise<InterestResult | null> {
    const [mine, theirs] = await Promise.all([
      tx.interest.findUnique({ where: { fromId_toId: { fromId, toId } } }),
      tx.interest.findUnique({ where: { fromId_toId: { fromId: toId, toId: fromId } } }),
    ]);
    // A second look (ADR 0065) reuses the earlier "Not now" row: one row per pair, ever.
    if (mine && !(mine.status === 'PASSED' && mine.secondLookAt)) return null;
    const write = (data: Prisma.InterestUncheckedCreateInput) =>
      mine ? tx.interest.update({ where: { id: mine.id }, data: { ...data, createdAt: now } }) : tx.interest.create({ data });
    if (theirs?.status === 'PENDING' && theirs.expiresAt > now) {
      await write({ fromId, toId, circleId, source, status: 'ACCEPTED', expiresAt: now, respondedAt: now, ...liked });
      return this.match(tx, theirs.id, toId, fromId, ownerId, now);
    }
    const i = await write({
        fromId,
        toId,
        circleId,
        source,
        status: 'PENDING',
        expiresAt: new Date(now.getTime() + this.rules.interestTtlDays * DAY),
        ...liked,
    });
    await this.notifications.record(tx, [toId], 'INTEREST_RECEIVED', i.id);
    return { matched: false, proposalId: null, conversationId: null };
  }

  /**
   * Both said yes: a confirmed CIRCLE_MATCH introduction, with the recommender recorded as the
   * initiator (provenance only — it grants them nothing), and a private conversation.
   */
  private async match(
    tx: Db,
    interestId: string,
    a: string,
    b: string,
    ownerId: string | null,
    now: Date,
    requestId?: string,
  ): Promise<InterestResult> {
    // An open match (ADR 0034) has no recommender, so no initiator is recorded.
    const proposal = await tx.introductionProposal.create({
      data: {
        type: ownerId ? 'CIRCLE_MATCH' : 'OPEN_MATCH',
        status: 'CONFIRMED',
        pairKey: pairKey(a, b),
        initiatorNamed: true,
        createdAt: now,
        activatedAt: now,
        confirmedAt: now,
        expiresAt: now,
        parties: {
          create: [a, b].map((userId) => ({ userId, addedById: ownerId, response: 'APPROVED' as const, respondedAt: now })),
        },
        ...(ownerId ? { facilitators: { create: { userId: ownerId, role: 'INITIATOR' as const } } } : {}),
      },
    });
    await tx.interest.update({
      where: { id: interestId },
      data: { status: 'ACCEPTED', respondedAt: now, proposalId: proposal.id },
    });
    for (const u of [a, b]) {
      await this.consent.grant(tx, u, 'INTRODUCTION_DISCLOSURE', 'WEB_SETTINGS', requestId);
    }
    const conversation = await this.conversations.openFor(tx, proposal.id, [a, b]);
    await this.notifications.record(tx, [a, b], 'INTRODUCTION_CONFIRMED', proposal.id);
    await this.log(tx, b, 'introduction.confirmed', proposal.id, requestId, { type: ownerId ? 'CIRCLE_MATCH' : 'OPEN_MATCH' });
    return { matched: true, proposalId: proposal.id, conversationId: conversation.id };
  }

  /**
   * Of `candidates`, those `userId` may be shown or matched with: both ready (complete, available,
   * not restricted), every hard rule met both ways (gender pairings, age, intentions,
   * deal-breakers, location), no block, and not already introduced or in an open introduction.
   */
  /** Used by the companion too (ADR 0039). */
  async eligibleFor(db: Db, userId: string, candidates: string[], now: Date, opts: { travel?: boolean } = {}): Promise<string[]> {
    if (!candidates.length || !this.config.participation.allowedPairings.length) return [];
    const ready = await this.matching.ready(db, now, [userId, ...candidates]);
    // Open singles: a Plus member's Travel Mode place counts too (ADR 0065 §2.5).
    const travelled = opts.travel ? await this.matching.withTravel(db, ready, now) : null;
    const me = ready.get(userId);
    if (!me) return [];
    const [blocks, proposals] = await Promise.all([
      db.block.findMany({
        where: {
          OR: [
            { blockerId: userId, blockedId: { in: candidates } },
            { blockedId: userId, blockerId: { in: candidates } },
          ],
        },
        select: { blockerId: true, blockedId: true },
      }),
      db.introductionProposal.findMany({
        where: {
          pairKey: { in: candidates.map((c) => pairKey(userId, c)) },
          status: { in: ['QUEUED', 'AWAITING_RESPONSES', 'CONFIRMED'] },
        },
        select: { pairKey: true },
      }),
    ]);
    const blocked = new Set(blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId)));
    const open = new Set(proposals.map((p) => p.pairKey));
    return candidates.filter((c) => {
      const them = ready.get(c);
      if (!them || blocked.has(c) || open.has(pairKey(userId, c))) return false;
      // Real members and the App Store review world never see each other.
      if (them.reviewDemo !== me.reviewDemo) return false;
      if (checkEligibility(me.profile, them.profile, this.config.participation.allowedPairings).length === 0) return true;
      const [tm, tt] = [travelled?.get(userId), travelled?.get(c)];
      return !!tm && !!tt && (tm !== me || tt !== them) && checkEligibility(tm.profile, tt.profile, this.config.participation.allowedPairings).length === 0;
    });
  }

  /** Cards for people the caller is allowed to see (callers check that first). */
  private async cards(sources: Source[], now: Date): Promise<PersonCard[]> {
    if (!sources.length) return [];
    const profiles = await this.prisma.participantProfile.findMany({
      where: { userId: { in: sources.map((s) => s.userId) } },
      include: {
        user: { select: { preferredName: true, hostedAt: true } },
        intention: { select: { intention: true } },
        preferences: { select: { interests: true } },
        photos: { where: { OR: [{ position: 0 }, { discover: true }] }, select: { position: true }, orderBy: { position: 'asc' } },
        prompts: { select: { prompt: true, answer: true }, orderBy: { position: 'asc' } },
        _count: { select: { photos: true } },
      },
    } satisfies Prisma.ParticipantProfileFindManyArgs);
    const byId = new Map(profiles.map((p) => [p.userId, p]));
    // Identity verified (ADR 0046): one separate indicator, never a promise of character.
    const verified = new Set(
      (
        await this.prisma.verificationRecord.findMany({
          where: { userId: { in: profiles.map((p) => p.userId) }, status: 'VERIFIED', expiresAt: { gt: now } },
          select: { userId: true },
        })
      ).map((v) => v.userId),
    );
    const confirmed = await this.confirmsFor(sources);
    return sources.flatMap((s) => {
      const p = byId.get(s.userId);
      // A card always has a face (ADR 0069).
      if (!p || !p._count.photos) return [];
      return [
        {
          userId: s.userId,
          firstName: p.user.preferredName ?? FALLBACK_NAME,
          age: p.dateOfBirthEncrypted ? ageOn(this.crypto.decrypt(p.dateOfBirthEncrypted), now) : null,
          location: p.state ? locationLabel(p.state, (p.area ?? null) as City | null) : null,
          intention: p.intention ? INTENTION_SHORT[p.intention.intention] : null,
          bio: p.bio,
          work: p.workStatus ? workLine({ status: p.workStatus, title: p.workTitle }) : null,
          confirms: confirmed(s),
          prompts: p.prompts.filter((x) => x.prompt in PROFILE_PROMPTS).map((x) => ({ prompt: x.prompt as ProfilePromptKey, answer: x.answer })),
          verified: verified.has(s.userId),
          interests: ((p.preferences?.interests ?? []) as InterestKey[]).map((k) => INTERESTS[k]).filter(Boolean),
          vouch: s.circleId ? (p.user.hostedAt ? `Profile set up by ${s.ownerName}` : vouchLine(s.vouch, s.ownerName)) : OPEN_LABEL,
          photoCount: p._count.photos,
          photos: p.photos.map((x) => x.position).slice(0, DISCOVER_PHOTOS),
          circleId: s.circleId,
          newcomer: s.newcomer ? { welcomedBy: s.ownerName } : null,
          // Shown with their yes before they joined the app: honest about who chose the photo.
          setUpBy: p.user.hostedAt && s.circleId ? s.ownerName : null,
        },
      ];
    });
  }

  /**
   * What people who know them confirmed (ADR 0084), only ever with the person's own yes: in the
   * circle the card comes from, and in recommendations they accepted from recommenders who may
   * still vouch, unless they keep recommendations out of their preview. Never who said it.
   */
  private async confirmsFor(sources: Source[]): Promise<(s: Source) => VouchConfirm[]> {
    const ids = [...new Set(sources.map((s) => s.userId))];
    const circleIds = [...new Set(sources.flatMap((s) => s.circleId ?? []))];
    const by = this.recommenders.vouchingFilter();
    const [circles, recs, kept] = await Promise.all([
      this.prisma.circleMember.findMany({
        where: { userId: { in: ids }, circleId: { in: circleIds }, status: 'ACTIVE', confirms: { isEmpty: false }, ...(by ? { circle: { owner: by } } : {}) },
        select: { userId: true, circleId: true, confirms: true },
      }),
      this.prisma.recommendation.findMany({
        where: { participantId: { in: ids }, status: 'ACCEPTED', confirms: { isEmpty: false }, ...(by ? { recommender: by } : {}) },
        select: { participantId: true, confirms: true },
      }),
      this.prisma.disclosurePermission.findMany({
        where: { userId: { in: ids }, field: 'RECOMMENDATIONS', level: { not: 'PREVIEW' } },
        select: { userId: true },
      }),
    ]);
    const hidden = new Set(kept.map((k) => k.userId));
    return (s) =>
      sortConfirms([
        ...circles.filter((m) => m.userId === s.userId && m.circleId === s.circleId).flatMap((m) => m.confirms),
        ...(hidden.has(s.userId) ? [] : recs.filter((r) => r.participantId === s.userId).flatMap((r) => r.confirms)),
      ]);
  }

  private async log(
    tx: Db,
    userId: string,
    action: string,
    targetId: string,
    requestId?: string,
    metadata?: Prisma.InputJsonObject,
  ) {
    await this.audit.record(
      { actorType: 'USER', actorUserId: userId, action, targetType: 'circle', targetId, requestId, metadata },
      tx,
    );
  }
}
