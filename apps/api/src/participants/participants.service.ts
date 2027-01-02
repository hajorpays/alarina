import { joined, JOINED_SELECT } from '../common/face';
import { closeEmptyCircles } from '../circles/empty-circles';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ConsentType, Prisma } from '@prisma/client';
import {
  ageOn,
  buildDisclosurePreview,
  DISCLOSURE_FIELD_KEYS,
  defaultDisclosure,
  isLevelAllowed,
  isPairingAllowed,
  credibilityIndicators,
  isValidIsoDate,
  MAX_AGE,
  stateOf,
  type City,
  type RelationshipStatus,
  type NigerianState,
  type DisclosurePreview,
  type DisclosureSettings,
  type Faith,
  type Genotype,
  type FaithImportance,
  type Gender,
  type Interest,
  type OnboardingSection,
  type ParticipantView,
  type PoolView,
  PROFILE_PROMPTS,
  WORK_TITLE_ASK,
  cleanWorkTitle,
  isWorkTitle,
  workComplete,
  type VouchConfirm,
  type ProfilePromptAnswer,
  type ProfilePromptKey,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { ConsentService } from '../consent/consent.service';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { MatchingService } from '../matching/matching.service';
import { RecommendersService } from '../recommenders/recommenders.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import {
  VerificationService,
  type VerificationSummary,
} from '../verification/verification.service';
import type {
  SetFaithDto,
  SetGenotypeDto,
  SetIntentionDto,
  UpdateBasicsDto,
  UpdateDisclosureDto,
  UpdatePreferencesDto,
} from './dto';

const PARTICIPATION_CONSENTS: ConsentType[] = [
  'MATCHMAKING_PARTICIPATION',
  'PREFERENCE_PROCESSING',
];
/** Everything withdrawn when someone leaves matchmaking. Account consent is untouched. */
const WITHDRAWAL_CONSENTS: ConsentType[] = [
  ...PARTICIPATION_CONSENTS,
  'SENSITIVE_DATA_FAITH',
  'SENSITIVE_DATA_GENOTYPE',
  'PLATFORM_DISCOVERY',
  'IDENTITY_VERIFICATION',
  'RECOMMENDATION_DISCLOSURE',
  // Not PROFILE_PHOTO_DISCLOSURE: everyone keeps a main photo where their name shows (ADR 0069).
];

/** Trust facts kept outside the profile (separate records — CLAUDE.md §8 invariants 3–4). */
interface TrustFacts {
  verification: VerificationSummary;
  phoneVerified: boolean;
  acceptedRecommendations: number;
  relationshipStatus: RelationshipStatus | null;
  /** In at least one circle (a coordinator who knows you let you in). */
  inCircle: boolean;
  /** What recommenders confirmed in recommendations this person accepted (ADR 0084). */
  confirms: VouchConfirm[];
}

const recommenderOnlyMessage =
  'Matchmaking on MyAlárinà is for singles. You can still help your friends find love as a recommender.';

/** Answers activation depends on: they can be changed but never cleared. */
const REQUIRED_PREFERENCES = [
  'ageMin',
  'ageMax',
  'hasChildren',
  'wantsChildren',
  'smoking',
  'drinking',
] as const satisfies readonly (keyof UpdatePreferencesDto)[];

const FULL_INCLUDE = {
  intention: true,
  preferences: true,
  disclosure: true,
  pool: true,
  // Never the image itself here: only whether one exists.
  photos: { select: { position: true, updatedAt: true, discover: true }, orderBy: { position: 'asc' } },
  user: { select: { preferredName: true } },
} satisfies Prisma.ParticipantProfileInclude;
type FullProfile = Prisma.ParticipantProfileGetPayload<{ include: typeof FULL_INCLUDE }>;

const notStarted = () =>
  new AppError(
    HttpStatus.CONFLICT,
    'PARTICIPATION_NOT_STARTED',
    'Join matchmaking first — it only takes a moment.',
  );

const invalid = (message: string) =>
  new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', message);

/**
 * A person's own participation record (CLAUDE.md §5.2, §6.4). Every method acts on the caller's
 * own record, identified by the session — there is no way to address another person's profile.
 */
@Injectable()
export class ParticipantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly consent: ConsentService,
    private readonly verification: VerificationService,
    private readonly matching: MatchingService,
    private readonly recommenders: RecommendersService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get pairings() {
    return this.config.participation.allowedPairings;
  }

  // ─── Reading ────────────────────────────────────────────────────────────────

  async view(userId: string, now = new Date()): Promise<ParticipantView> {
    const p = await this.prisma.participantProfile.findUnique({
      where: { userId },
      include: FULL_INCLUDE,
    });
    return this.toView(p, now, await this.trustFacts(userId, now));
  }

  private async trustFacts(userId: string, now: Date): Promise<TrustFacts> {
    const [verification, user, vouch] = await Promise.all([
      this.verification.summary(this.prisma, userId, now),
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { phoneVerifiedAt: true, relationshipStatus: true },
      }),
      // ADR 0064: with recommender approval on, only approved recommenders' vouches count.
      this.recommenders.vouchFacts(this.prisma, userId),
    ]);
    const { acceptedRecommendations, inCircle, confirms } = vouch;
    return {
      verification,
      phoneVerified: user.phoneVerifiedAt !== null,
      acceptedRecommendations,
      relationshipStatus: user.relationshipStatus,
      inCircle,
      confirms,
    };
  }

  /**
   * "Be open" is earned: someone who knows you has vouched, by letting you into their circle or
   * recommending you (OPEN_NEEDS_VOUCH). Strangers can't meet strangers here.
   */
  private vouched(trust: Pick<TrustFacts, 'acceptedRecommendations' | 'inCircle'>): boolean {
    return !this.config.participation.openNeedsVouch || trust.inCircle || trust.acceptedRecommendations > 0;
  }

  private dec(value: string | null | undefined): string | null {
    return value ? this.crypto.decrypt(value) : null;
  }

  private disclosureOf(p: FullProfile | null): DisclosureSettings {
    const s = defaultDisclosure();
    for (const row of p?.disclosure ?? []) s[row.field] = row.level;
    return s;
  }

  missingSections(p: FullProfile | null): OnboardingSection[] {
    const missing: OnboardingSection[] = [];
    if (!p?.dateOfBirthEncrypted || !p.state) missing.push('basics');
    if (this.pairings.length > 0 && (!p?.genderEncrypted || !p.seekingGenderEncrypted)) {
      missing.push('matchingDetails');
    }
    if (!p?.intention) missing.push('intention');
    const pr = p?.preferences;
    if (pr?.ageMin == null || pr.ageMax == null) missing.push('partner');
    if (
      pr?.hasChildren == null ||
      pr.wantsChildren == null ||
      pr.smoking == null ||
      pr.drinking == null
    ) {
      missing.push('lifestyle');
    }
    // ADR 0034: a photo is part of setup.
    if (this.config.participation.requirePhoto && !p?.photos.length) missing.push('photos');
    return missing;
  }

  poolView(p: FullProfile | null, now: Date, trust: TrustFacts): PoolView {
    const pool = p?.pool;
    const pauseOver = pool?.status === 'PAUSED' && pool.pausedUntil && pool.pausedUntil <= now;
    const status = pauseOver ? 'OPTED_IN' : (pool?.status ?? 'OPTED_OUT');
    const blockers: string[] = [];
    if (p?.status !== 'ACTIVE') blockers.push('Finish setting up your matchmaking profile.');
    if (status === 'OPTED_OUT') blockers.push("You haven't chosen to be open.");
    if (status === 'PAUSED') blockers.push("You're taking a break.");
    if (this.config.participation.requirePhoto && !p?.photos.length) blockers.push('Add a photo first.');
    if (p?.intention && !p.intention.availableToMeet) {
      blockers.push("You've said you're not available to meet anyone right now.");
    }
    const v = trust.verification.status;
    if (!this.config.verification.required) {
      // ADR 0031: ID verification is optional for now.
    } else if (v === 'PENDING') {
      blockers.push("We're waiting for your identity verification result.");
    } else if (v === 'REQUIRES_REVIEW') {
      blockers.push('Your identity verification is being reviewed.');
    } else if (v !== 'VERIFIED') {
      blockers.push("Verify your identity — everyone is verified before they're introduced.");
    }
    if (this.pairings.length === 0) {
      blockers.push("Meeting open singles hasn't started yet.");
    }
    return {
      status,
      pausedUntil: status === 'PAUSED' ? (pool?.pausedUntil?.toISOString() ?? null) : null,
      considered: blockers.length === 0,
      blockers,
    };
  }

  private toView(p: FullProfile | null, now: Date, trust: TrustFacts): ParticipantView {
    const dob = this.dec(p?.dateOfBirthEncrypted);
    const pr = p?.preferences;
    const faith = this.dec(pr?.faithEncrypted) as Faith | null;
    const importance = this.dec(pr?.faithImportanceEncrypted) as FaithImportance | null;
    return {
      // A bare profile that only holds your photo (ADR 0069) hasn't started matchmaking.
      status: !p || (p.status === 'ONBOARDING' && !p.preferences) ? 'NOT_STARTED' : p.status,
      dateOfBirth: dob,
      age: dob ? ageOn(dob, now) : null,
      state: p?.state ?? null,
      area: (p?.area ?? null) as City | null,
      gender: this.dec(p?.genderEncrypted) as Gender | null,
      seekingGender: this.dec(p?.seekingGenderEncrypted) as Gender | null,
      intention: p?.intention
        ? {
            intention: p.intention.intention,
            openToMarriage: p.intention.openToMarriage,
            openToSerious: p.intention.openToSerious,
            marriageTimeline: p.intention.marriageTimeline,
            availableToMeet: p.intention.availableToMeet,
            confirmedAt: p.intention.confirmedAt.toISOString(),
          }
        : null,
      preferences: {
        ageMin: pr?.ageMin ?? null,
        ageMax: pr?.ageMax ?? null,
        partnerStates: pr?.partnerStates ?? [],
        partnerAreas: (pr?.partnerAreas ?? []) as City[],
        hasChildren: pr?.hasChildren ?? null,
        wantsChildren: pr?.wantsChildren ?? null,
        smoking: pr?.smoking ?? null,
        drinking: pr?.drinking ?? null,
        relocation: pr?.relocation ?? null,
        familyInvolvement: pr?.familyInvolvement ?? null,
        intercultural: pr?.intercultural ?? null,
        dealBreakers: pr?.dealBreakers ?? [],
        interests: (pr?.interests ?? []) as Interest[],
      },
      faith: faith && importance ? { faith, importance } : null,
      genotype: this.dec(pr?.genotypeEncrypted) as Genotype | null,
      disclosure: this.disclosureOf(p),
      photo: {
        uploaded: !!p?.photos.length,
        updatedAt: p?.photos[0]?.updatedAt.toISOString() ?? null,
      },
      photos: (p?.photos ?? []).map((x) => ({ position: x.position, updatedAt: x.updatedAt.toISOString(), discover: x.position === 0 || x.discover })),
      bio: p?.bio ?? null,
      work: p?.workStatus ? { status: p.workStatus, title: p.workTitle } : null,
      vouchConfirms: this.disclosureOf(p).RECOMMENDATIONS === 'PREVIEW' ? trust.confirms : [],
      pool: this.poolView(p, now, trust),
      verificationStatus: trust.verification.status,
      indicators: credibilityIndicators({
        phoneVerified: trust.phoneVerified,
        identityVerified: trust.verification.status === 'VERIFIED',
        selfieVerified: trust.verification.selfieVerified,
        acceptedRecommendations: trust.acceptedRecommendations,
        intentionConfirmed: Boolean(p?.intention && p.status !== 'WITHDRAWN'),
      }),
      missing: p && p.status !== 'WITHDRAWN' ? this.missingSections(p) : [],
      relationshipStatus: trust.relationshipStatus,
      recommenderOnly: trust.relationshipStatus !== null && trust.relationshipStatus !== 'SINGLE',
      matchingDetailsEnabled: this.pairings.length > 0,
      standardsAgreed: !!p?.standardsAgreedAt,
      canBeOpen: this.vouched(trust),
      vouched: trust.inCircle || trust.acceptedRecommendations > 0,
      vouchedLaunch: this.config.recommenders.vouchedLaunch,
      allowedPairings: this.pairings,
      activatedAt: p?.activatedAt?.toISOString() ?? null,
    };
  }

  /** Exactly what a proposed match would see at each stage (CLAUDE.md §6.3 preview). */
  async disclosurePreview(userId: string): Promise<DisclosurePreview> {
    const p = await this.prisma.participantProfile.findUnique({
      where: { userId },
      include: FULL_INCLUDE,
    });
    if (!p || !joined(p)) throw notStarted();
    const now = new Date();
    const trust = await this.trustFacts(userId, now);
    const v = this.toView(p, now, trust);
    const recs = await this.prisma.recommendation.findMany({
      where: { participantId: userId, status: 'ACCEPTED' },
      orderBy: { respondedAt: 'asc' },
    });
    return buildDisclosurePreview(
      {
        firstName: p.user.preferredName,
        age: v.age,
        state: v.state,
        area: v.area,
        intention: v.intention?.intention ?? null,
        interests: v.preferences.interests,
        hasChildren: v.preferences.hasChildren,
        wantsChildren: v.preferences.wantsChildren,
        smoking: v.preferences.smoking,
        drinking: v.preferences.drinking,
        faith: v.faith?.faith ?? null,
        hasPhoto: p.photos.length > 0,
        trust: {
          phoneVerified: trust.phoneVerified,
          identityVerified: trust.verification.status === 'VERIFIED',
          selfieVerified: trust.verification.selfieVerified,
        },
        recommendations: recs.map((r) => ({
          relationship: r.relationship,
          acquaintance: r.acquaintance,
          // A note is only ever shown where the participant chose to share it.
          note: r.shareNote && r.noteEncrypted ? this.crypto.decrypt(r.noteEncrypted) : null,
        })),
      },
      v.disclosure,
    );
  }

  // ─── Starting, activating, withdrawing ──────────────────────────────────────

  /** Creates (or restarts) the caller's own profile in ONBOARDING, with the two consents. */
  /**
   * Your relationship status (ADR 0048). Saying you're not single makes the account
   * recommender-only: if you were taking part in matchmaking, you leave it exactly as with
   * "Step back" (circles, passes and pending introductions end, and nobody is told why).
   */
  async setRelationshipStatus(userId: string, status: RelationshipStatus, requestId?: string): Promise<ParticipantView> {
    const taken = status !== 'SINGLE';
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { relationshipStatus: status, relationshipStatusAt: new Date() } });
      // The status itself stays out of the audit log; whether it ends matchmaking is enough.
      await this.audit.record(
        { actorType: 'USER', actorUserId: userId, action: 'account.relationship_status_set', targetType: 'user', targetId: userId, metadata: { recommenderOnly: taken }, requestId },
        tx,
      );
    });
    if (taken) {
      const p = await this.prisma.participantProfile.findUnique({ where: { userId }, select: JOINED_SELECT });
      if (joined(p)) await this.withdraw(userId, requestId);
    }
    return this.view(userId);
  }

  /** Only singles take part (ADR 0048). Throws for anyone else, or if they haven't said. */
  private async assertSingle(db: Db, userId: string): Promise<void> {
    const { relationshipStatus } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { relationshipStatus: true } });
    if (relationshipStatus === null) {
      throw new AppError(HttpStatus.CONFLICT, 'RELATIONSHIP_STATUS_NEEDED', 'Tell us your relationship status first.');
    }
    if (relationshipStatus !== 'SINGLE') throw new AppError(HttpStatus.FORBIDDEN, 'RECOMMENDER_ONLY', recommenderOnlyMessage);
  }

  /**
   * The community standards, agreed once in setup: here for something real; no hookups or sexual
   * requests; no paid or "sugar" dating, no asking for money; respect. Recorded with the time, so a
   * warning or a removal can point to what was agreed. Audited.
   */
  async agreeStandards(userId: string, requestId?: string): Promise<ParticipantView> {
    const updated = await this.prisma.participantProfile.updateMany({ where: { userId, standardsAgreedAt: null }, data: { standardsAgreedAt: new Date() } });
    if (updated.count) {
      await this.audit.record({ actorType: 'USER', actorUserId: userId, action: 'participant.standards_agreed', targetType: 'user', targetId: userId, requestId });
    }
    return this.view(userId);
  }

  async start(userId: string, requestId?: string, relationshipStatus?: RelationshipStatus): Promise<ParticipantView> {
    if (relationshipStatus) {
      await this.prisma.user.update({ where: { id: userId }, data: { relationshipStatus, relationshipStatusAt: new Date() } });
    }
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `participant:${userId}`);
      await this.assertSingle(tx, userId);
      const existing = await tx.participantProfile.findUnique({ where: { userId }, include: { preferences: { select: { userId: true } } } });
      for (const type of PARTICIPATION_CONSENTS) {
        await this.consent.grant(tx, userId, type, 'WEB_ONBOARDING', requestId);
      }
      // A bare profile holding only your photo (ADR 0069) is filled in like a new one.
      const bare = !!existing && existing.status === 'ONBOARDING' && !existing.preferences;
      if (existing && existing.status !== 'WITHDRAWN' && !bare) return;

      if (existing && !bare) {
        await tx.participantProfile.update({
          where: { userId },
          data: {
            status: 'ONBOARDING',
            withdrawnAt: null,
            activatedAt: null,
            startedAt: new Date(),
          },
        });
      } else if (!existing) {
        await tx.participantProfile.create({ data: { userId } });
      } else {
        await tx.participantProfile.update({ where: { userId }, data: { startedAt: new Date() } });
      }
      await tx.participantPreferences.create({ data: { userId } });
      await tx.matchmakingPoolSetting.create({ data: { userId } });
      await tx.disclosurePermission.createMany({
        data: DISCLOSURE_FIELD_KEYS.map((field) => ({
          userId,
          field,
          level: defaultDisclosure()[field],
        })),
        skipDuplicates: true,
      });
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: userId,
          action: existing ? 'participant.restarted' : 'participant.started',
          targetType: 'participant_profile',
          targetId: userId,
          requestId,
        },
        tx,
      );
    });
    return this.view(userId);
  }

  /** Loads the caller's own non-withdrawn profile inside a transaction, or refuses. */
  private async ownProfile(tx: Db, userId: string) {
    await lockKey(tx, `participant:${userId}`);
    const p = await tx.participantProfile.findUnique({ where: { userId }, include: { preferences: { select: { userId: true } } } });
    if (!p || !joined(p)) throw notStarted();
    return p;
  }

  private async record(
    tx: Db,
    userId: string,
    action: string,
    requestId?: string,
    metadata?: Prisma.InputJsonObject,
  ) {
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId: userId,
        action,
        targetType: 'participant_profile',
        targetId: userId,
        metadata,
        requestId,
      },
      tx,
    );
  }

  async activate(userId: string, requestId?: string): Promise<ParticipantView> {
    await this.prisma.$transaction(async (tx) => {
      const base = await this.ownProfile(tx, userId);
      if (base.status === 'ACTIVE') return;
      await this.assertSingle(tx, userId);
      for (const type of PARTICIPATION_CONSENTS) {
        if (!(await this.consent.isActive(tx, userId, type))) {
          throw new AppError(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'CONSENT_REQUIRED',
            'Please confirm your matchmaking consent first.',
          );
        }
      }
      const full = await tx.participantProfile.findUniqueOrThrow({
        where: { userId },
        include: FULL_INCLUDE,
      });
      const missing = this.missingSections(full);
      if (missing.length) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'ONBOARDING_INCOMPLETE',
          'A few answers are still needed before you can activate matchmaking.',
          { missing },
        );
      }
      const dob = this.dec(full.dateOfBirthEncrypted)!;
      if (ageOn(dob) < 18) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'UNDER_18',
          'You need to be 18 or older to join matchmaking.',
        );
      }
      await tx.participantProfile.update({
        where: { userId },
        data: { status: 'ACTIVE', activatedAt: new Date() },
      });
      await tx.userRole.upsert({
        where: { userId_role: { userId, role: 'PARTICIPANT' } },
        update: {},
        create: { userId, role: 'PARTICIPANT' },
      });
      await this.record(tx, userId, 'participant.activated', requestId);
    });
    return this.view(userId);
  }

  /**
   * Leaves matchmaking: deletes matching data (preferences, intention, faith, date of birth,
   * gender), opts out of discovery, revokes Trusted Circle grants and withdraws the related
   * consents. The account and the consent history remain.
   */
  async withdraw(userId: string, requestId?: string): Promise<ParticipantView> {
    await this.prisma.$transaction(async (tx) => {
      await this.ownProfile(tx, userId);
      await tx.relationshipIntention.deleteMany({ where: { userId } });
      await tx.participantPreferences.deleteMany({ where: { userId } });
      await tx.disclosurePermission.deleteMany({ where: { userId } });
      // The main photo stays: it shows wherever your name does (ADR 0069). The rest were for matchmaking.
      await tx.profilePhoto.deleteMany({ where: { userId, position: { gt: 0 } } });
      await tx.matchmakingPoolSetting.deleteMany({ where: { userId } });
      await tx.participantProfile.update({
        where: { userId },
        data: {
          status: 'WITHDRAWN',
          withdrawnAt: new Date(),
          activatedAt: null,
          dateOfBirthEncrypted: null,
          state: null,
          area: null,
          genderEncrypted: null,
          seekingGenderEncrypted: null,
          bio: null,
          workStatus: null,
          workTitle: null,
        },
      });
      await tx.userRole.deleteMany({ where: { userId, role: 'PARTICIPANT' } });
      const now = new Date();
      await tx.trustedCircleMember.updateMany({
        where: { participantId: userId, status: 'ACTIVE' },
        data: { status: 'REVOKED', revokedAt: now },
      });
      await tx.trustInvite.updateMany({
        where: { participantId: userId, acceptedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      // Recommendations belonged to this participation; a rejoin starts afresh.
      await tx.recommendation.deleteMany({ where: { participantId: userId } });
      // Singles Circles are only for singles (ADR 0033): stepping out of matchmaking leaves every
      // circle, ends passes and Spotlights, and drops invites and requests. Nobody is told why.
      const leaving = await tx.circleMember.findMany({
        where: { userId, status: { in: ['ACTIVE', 'REQUESTED', 'INVITED'] } },
        select: { circleId: true },
      });
      await tx.circleMember.updateMany({
        where: { userId, status: { in: ['ACTIVE', 'REQUESTED', 'INVITED'] } },
        data: { status: 'LEFT', confirms: [], showInCircle: false, spotlightOptIn: false, decidedAt: now },
      });
      // A circle never exists without people (ADR 0036).
      await closeEmptyCircles(tx, leaving.map((m) => m.circleId));
      await tx.circlePass.updateMany({ where: { seekerId: userId, revokedAt: null }, data: { revokedAt: now } });
      await tx.spotlight.updateMany({ where: { seekerId: userId, status: 'PROPOSED' }, data: { status: 'EXPIRED' } });
      await tx.circleVisitRequest.updateMany({ where: { seekerId: userId, status: 'PENDING' }, data: { status: 'DISMISSED', decidedAt: now } });
      await this.verification.closeForWithdrawal(tx, userId);
      // Pending introductions close (shown to the other person like any other ending) and
      // referrals about them stop working (CLAUDE.md §6.10 C).
      // Confirmed introductions and their conversations remain (ADR 0010).
      await this.matching.closeOpenFor(tx, userId, undefined, ['QUEUED', 'AWAITING_RESPONSES']);
      await this.matching.revokeReferralsAbout(tx, userId);
      await this.consent.withdraw(tx, userId, WITHDRAWAL_CONSENTS, requestId);
      await this.record(tx, userId, 'participant.withdrawn', requestId);
    });
    return this.view(userId);
  }

  // ─── Onboarding answers ─────────────────────────────────────────────────────

  async updateBasics(userId: string, dto: UpdateBasicsDto, requestId?: string) {
    const data: Prisma.ParticipantProfileUpdateInput = {};
    const changed: string[] = [];

    if (dto.dateOfBirth !== undefined) {
      if (!isValidIsoDate(dto.dateOfBirth)) throw invalid('Enter a real date of birth.');
      const age = ageOn(dto.dateOfBirth);
      if (age < 18) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'UNDER_18',
          'You need to be 18 or older to join matchmaking.',
        );
      }
      if (age > 100) throw invalid('Enter a real date of birth.');
      data.dateOfBirthEncrypted = this.crypto.encrypt(dto.dateOfBirth);
      changed.push('dateOfBirth');
    }
    if (dto.state !== undefined || dto.area !== undefined) {
      // A city implies its state; a state on its own means "elsewhere in that state".
      const state: NigerianState | undefined = dto.area ? stateOf(dto.area) : dto.state;
      if (dto.area && dto.state && dto.state !== state) {
        throw invalid('That city is not in the state you chose.');
      }
      if (!state) throw invalid('Choose the state you live in.');
      data.state = state;
      data.area = dto.area ?? null;
      changed.push('state', 'area');
    }
    if (dto.gender !== undefined || dto.seekingGender !== undefined) {
      if (this.pairings.length === 0) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'MATCHING_DETAILS_UNAVAILABLE',
          "This question isn't available yet.",
        );
      }
      if (!dto.gender || !dto.seekingGender) {
        throw invalid('Answer both "I am" and "I\'d like to be introduced to".');
      }
      if (
        !isPairingAllowed(this.pairings, { gender: dto.gender, seekingGender: dto.seekingGender })
      ) {
        throw invalid("We can't offer introductions for that choice during the pilot.");
      }
      data.genderEncrypted = this.crypto.encrypt(dto.gender);
      data.seekingGenderEncrypted = this.crypto.encrypt(dto.seekingGender);
      changed.push('matchingDetails');
    }
    if (dto.bio !== undefined) {
      const bio = dto.bio?.replace(/\s+/g, ' ').trim() ?? '';
      data.bio = bio || null;
      changed.push('bio');
    }
    if (dto.workStatus !== undefined) {
      // Required by the app's setup, never by the server: older apps don't ask (ADR 0084).
      const title = dto.workStatus && WORK_TITLE_ASK[dto.workStatus] ? cleanWorkTitle(dto.workTitle) : null;
      if (dto.workStatus && !workComplete(dto.workStatus, title)) throw invalid('Add what you do.');
      if (title && !isWorkTitle(title)) throw invalid('Use a few words for what you do, without links or phone numbers.');
      data.workStatus = dto.workStatus;
      data.workTitle = title;
      changed.push('work');
    } else if (dto.workTitle !== undefined) {
      throw invalid('Say how you work first.');
    }

    await this.prisma.$transaction(async (tx) => {
      const current = await this.ownProfile(tx, userId);
      if (
        dto.dateOfBirth !== undefined &&
        this.dec(current.dateOfBirthEncrypted) !== dto.dateOfBirth &&
        (await this.verification.locksDateOfBirth(tx, userId))
      ) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'DOB_LOCKED',
          'Your date of birth is confirmed by your identity verification. Contact support if it is wrong.',
        );
      }
      if (changed.length) {
        await tx.participantProfile.update({ where: { userId }, data });
        // Field names only — never values (dates of birth or gender must not reach the audit log).
        await this.record(tx, userId, 'participant.basics_updated', requestId, { fields: changed });
      }
    });
    return this.view(userId);
  }

  async setIntention(userId: string, dto: SetIntentionDto, requestId?: string) {
    const data = {
      intention: dto.intention,
      // Openness flags are stored only where ADR 0003 gives them meaning.
      openToMarriage: dto.intention === 'SERIOUS_RELATIONSHIP' && dto.openToMarriage === true,
      openToSerious: dto.intention === 'OPEN_TO_EXPLORING' && dto.openToSerious === true,
      marriageTimeline: dto.marriageTimeline ?? null,
      availableToMeet: dto.availableToMeet,
      confirmedAt: new Date(),
    };
    await this.prisma.$transaction(async (tx) => {
      await this.ownProfile(tx, userId);
      await tx.relationshipIntention.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
      await this.record(tx, userId, 'participant.intention_confirmed', requestId, {
        intention: dto.intention,
        availableToMeet: dto.availableToMeet,
      });
    });
    return this.view(userId);
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto, requestId?: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.ownProfile(tx, userId);
      const current = await tx.participantPreferences.findUniqueOrThrow({ where: { userId } });

      const ageMin = dto.ageMin !== undefined ? dto.ageMin : current.ageMin;
      const ageMax = dto.ageMax !== undefined ? dto.ageMax : current.ageMax;
      if (ageMin != null && ageMax != null && ageMin > ageMax) {
        throw invalid('The youngest age must not be above the oldest age.');
      }
      if (ageMax != null && ageMax > MAX_AGE) throw invalid('Choose an age up to 80.');
      const dealBreakers = dto.dealBreakers ?? current.dealBreakers;
      if (
        dealBreakers.includes('PARTNER_WANTS_CHILDREN') &&
        dealBreakers.includes('PARTNER_DOES_NOT_WANT_CHILDREN')
      ) {
        throw invalid('Those two deal-breakers would rule out everyone — choose one.');
      }

      for (const key of REQUIRED_PREFERENCES) {
        if (dto[key] === null) throw invalid('You can change this answer, but not remove it.');
      }

      const data: Prisma.ParticipantPreferencesUpdateInput = {};
      const changed: string[] = [];
      const set = <K extends keyof UpdatePreferencesDto>(key: K, value: unknown) => {
        if (dto[key] === undefined) return;
        (data as Record<string, unknown>)[key] = value;
        changed.push(key);
      };
      set('ageMin', dto.ageMin ?? null);
      set('ageMax', dto.ageMax ?? null);
      set('partnerStates', dto.partnerStates ?? []);
      set('partnerAreas', dto.partnerAreas ?? []);
      set('hasChildren', dto.hasChildren ?? null);
      set('wantsChildren', dto.wantsChildren ?? null);
      set('smoking', dto.smoking ?? null);
      set('drinking', dto.drinking ?? null);
      set('relocation', dto.relocation ?? null);
      set('familyInvolvement', dto.familyInvolvement ?? null);
      set('intercultural', dto.intercultural ?? null);
      set('dealBreakers', dto.dealBreakers ?? []);
      set('interests', dto.interests ?? []);

      if (changed.length) {
        await tx.participantPreferences.update({ where: { userId }, data });
        await this.record(tx, userId, 'participant.preferences_updated', requestId, {
          fields: changed,
        });
      }
    });
    return this.view(userId);
  }

  /** Faith is optional and separately consented (ADR 0004). */
  async setFaith(userId: string, dto: SetFaithDto, requestId?: string) {
    if (dto.faith === 'PREFER_NOT_TO_SAY' && dto.importance === 'ESSENTIAL') {
      throw invalid('To make faith essential, tell us your faith — or choose a different option.');
    }
    await this.prisma.$transaction(async (tx) => {
      await this.ownProfile(tx, userId);
      await this.consent.grant(tx, userId, 'SENSITIVE_DATA_FAITH', 'WEB_ONBOARDING', requestId);
      await tx.participantPreferences.update({
        where: { userId },
        data: {
          faithEncrypted: this.crypto.encrypt(dto.faith),
          faithImportanceEncrypted: this.crypto.encrypt(dto.importance),
        },
      });
      await this.record(tx, userId, 'participant.faith_set', requestId);
    });
    return this.view(userId);
  }

  /**
   * Genotype (ADR 0038): stored encrypted with its own consent, read only by the matching rule.
   * The audit entry never carries the answer.
   */
  /** Your prompt answers, in order (ADR 0046). */
  async prompts(userId: string): Promise<ProfilePromptAnswer[]> {
    const rows = await this.prisma.profilePrompt.findMany({ where: { userId }, orderBy: { position: 'asc' } });
    return rows.filter((r) => r.prompt in PROFILE_PROMPTS).map((r) => ({ prompt: r.prompt as ProfilePromptKey, answer: r.answer }));
  }

  /** Replaces your prompt answers. A like on a prompt you remove still arrives, without the quote. */
  async setPrompts(userId: string, list: { prompt: ProfilePromptKey; answer: string }[], requestId?: string): Promise<ProfilePromptAnswer[]> {
    const seen = new Set<string>();
    const clean = list
      .map((p) => ({ prompt: p.prompt, answer: p.answer.replace(/\s+/g, ' ').trim() }))
      .filter((p) => p.answer.length >= 2 && !seen.has(p.prompt) && seen.add(p.prompt));
    await this.prisma.$transaction(async (tx) => {
      await this.ownProfile(tx, userId);
      await tx.profilePrompt.deleteMany({ where: { userId } });
      if (clean.length) {
        await tx.profilePrompt.createMany({ data: clean.map((p, position) => ({ userId, prompt: p.prompt, answer: p.answer, position })) });
      }
      await this.record(tx, userId, 'participant.prompts_set', requestId);
    });
    return this.prompts(userId);
  }

  async setGenotype(userId: string, dto: SetGenotypeDto, requestId?: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.ownProfile(tx, userId);
      await this.consent.grant(tx, userId, 'SENSITIVE_DATA_GENOTYPE', 'WEB_ONBOARDING', requestId);
      await tx.participantPreferences.update({ where: { userId }, data: { genotypeEncrypted: this.crypto.encrypt(dto.genotype) } });
      await this.record(tx, userId, 'participant.genotype_set', requestId);
    });
    return this.view(userId);
  }

  /** Withdrawing the consent deletes the answer; matching then treats it as unknown (AA only). */
  async removeGenotype(userId: string, requestId?: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.ownProfile(tx, userId);
      await tx.participantPreferences.update({ where: { userId }, data: { genotypeEncrypted: null } });
      await this.consent.withdraw(tx, userId, ['SENSITIVE_DATA_GENOTYPE'], requestId);
      await this.record(tx, userId, 'participant.genotype_removed', requestId);
    });
    return this.view(userId);
  }

  /** Withdrawing faith consent deletes the stored answers and hides faith from disclosure. */
  async removeFaith(userId: string, requestId?: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.ownProfile(tx, userId);
      await tx.participantPreferences.update({
        where: { userId },
        data: { faithEncrypted: null, faithImportanceEncrypted: null },
      });
      await tx.disclosurePermission.updateMany({
        where: { userId, field: 'FAITH' },
        data: { level: 'HIDDEN' },
      });
      await this.consent.withdraw(tx, userId, ['SENSITIVE_DATA_FAITH'], requestId);
      await this.record(tx, userId, 'participant.faith_removed', requestId);
    });
    return this.view(userId);
  }

  async updateDisclosure(userId: string, dto: UpdateDisclosureDto, requestId?: string) {
    const entries = DISCLOSURE_FIELD_KEYS.flatMap((field) => {
      const level = dto[field];
      return level ? [{ field, level }] : [];
    });
    for (const { field, level } of entries) {
      if (!isLevelAllowed(field, level)) {
        throw invalid("That choice isn't available for this item.");
      }
    }
    await this.prisma.$transaction(async (tx) => {
      await this.ownProfile(tx, userId);
      for (const { field, level } of entries) {
        await tx.disclosurePermission.upsert({
          where: { userId_field: { userId, field } },
          create: { userId, field, level },
          update: { level },
        });
      }
      // Showing your photo is a separate, revocable consent (CLAUDE.md §6.3, ADR 0027).
      const photo = entries.find((e) => e.field === 'PHOTO');
      if (photo?.level === 'AFTER_MUTUAL') {
        if (!(await tx.profilePhoto.count({ where: { userId } }))) {
          throw invalid('Add a photo first, then choose who can see it.');
        }
        await this.consent.grant(tx, userId, 'PROFILE_PHOTO_DISCLOSURE', 'WEB_SETTINGS', requestId);
      } else if (photo) {
        await this.consent.withdraw(tx, userId, ['PROFILE_PHOTO_DISCLOSURE'], requestId);
      }
      if (entries.length) {
        await this.record(tx, userId, 'disclosure.updated', requestId, {
          changes: entries.map((e) => `${e.field}:${e.level}`),
        });
      }
    });
    return (await this.view(userId)).disclosure;
  }

  // ─── Platform-wide discovery opt-in (CLAUDE.md §6.8) ────────────────────────

  async poolAction(
    userId: string,
    action: 'OPT_IN' | 'PAUSE' | 'RESUME' | 'OPT_OUT',
    pauseDays: number | undefined,
    requestId?: string,
  ): Promise<PoolView> {
    await this.prisma.$transaction(async (tx) => {
      const p = await this.ownProfile(tx, userId);
      const pool = await tx.matchmakingPoolSetting.findUniqueOrThrow({ where: { userId } });
      const now = new Date();
      let data: Prisma.MatchmakingPoolSettingUpdateInput;

      switch (action) {
        case 'OPT_IN': {
          if (p.status !== 'ACTIVE') {
            throw new AppError(
              HttpStatus.CONFLICT,
              'PARTICIPATION_NOT_ACTIVE',
              'Activate your matchmaking profile first.',
            );
          }
          if (!this.vouched(await this.trustFacts(userId, now))) {
            throw new AppError(HttpStatus.CONFLICT, 'OPEN_NEEDS_VOUCH', 'Be open unlocks once you’re in a circle or a friend has recommended you.');
          }
          // ADR 0034: being open shows your Discover photos to other open singles who fit.
          const hasPhoto = (await tx.profilePhoto.count({ where: { userId } })) > 0;
          if (!hasPhoto && this.config.participation.requirePhoto) {
            throw new AppError(HttpStatus.CONFLICT, 'PHOTO_REQUIRED', 'Add a photo first.');
          }
          // Without a photo nobody sees you as open (the open pool needs one), so nothing is shared.
          if (hasPhoto) {
            await tx.disclosurePermission.upsert({
              where: { userId_field: { userId, field: 'PHOTO' } },
              create: { userId, field: 'PHOTO', level: 'AFTER_MUTUAL' },
              update: { level: 'AFTER_MUTUAL' },
            });
            await this.consent.grant(tx, userId, 'PROFILE_PHOTO_DISCLOSURE', 'WEB_SETTINGS', requestId);
          }
          await this.consent.grant(tx, userId, 'PLATFORM_DISCOVERY', 'WEB_SETTINGS', requestId);
          data = { status: 'OPTED_IN', pausedUntil: null };
          break;
        }
        case 'PAUSE': {
          if (pool.status === 'OPTED_OUT') {
            throw invalid("You're not open right now.");
          }
          const days = Math.min(pauseDays ?? 30, this.config.participation.maxPauseDays);
          data = { status: 'PAUSED', pausedUntil: new Date(now.getTime() + days * 86_400_000) };
          break;
        }
        case 'RESUME':
          if (pool.status !== 'PAUSED') throw invalid("You're not on a break.");
          data = { status: 'OPTED_IN', pausedUntil: null };
          break;
        case 'OPT_OUT':
          await this.consent.withdraw(tx, userId, ['PLATFORM_DISCOVERY'], requestId);
          // Platform suggestions not yet answered close; friend introductions are unaffected.
          await this.matching.closeOpenFor(
            tx,
            userId,
            ['PLATFORM_DISCOVERED'],
            ['AWAITING_RESPONSES'],
          );
          data = { status: 'OPTED_OUT', pausedUntil: null };
          break;
      }
      await tx.matchmakingPoolSetting.update({
        where: { userId },
        data: { ...data, changedAt: now },
      });
      await this.record(tx, userId, `pool.${action.toLowerCase()}`, requestId);
    });
    return (await this.view(userId)).pool;
  }
}
