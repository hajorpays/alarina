import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma, UserStatus } from '@prisma/client';
import {
  ADMIN_ID_PREFIX_MIN,
  ADMIN_ROLES,
  ADMIN_PAGE_DEFAULT,
  ageOn,
  isAdminRole,
  maskEmail,
  normalizeEmail,
  type AdminAccountStatus,
  type AdminMatchmakingStatus,
  type AdminMemberDetail,
  type AdminMemberListRow,
  type AdminMemberProfile,
  type AdminMemberRow,
  type AdminPage,
  type AdminSafetyEvent,
  type AdminSignInMethod,
  type AdminSuspensionResult,
  type Role,
  type VerificationStatus,
  workLine,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import type { AuthContext } from '../common/request-context';
import { CryptoService } from '../crypto/crypto.service';
import { RecommendersService } from '../recommenders/recommenders.service';
import { PrismaService } from '../prisma/prisma.service';
import { SafetyReviewService } from '../safety/safety-review.service';
import { VerificationService } from '../verification/verification.service';
import type { MemberListQueryDto, MemberSearchQueryDto, RestoreDto, SuspendDto } from './dto';

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that account.");

/** Roles that may see safety signals about a person (reports and blocks against them). */
const SAFETY_ROLES: Role[] = ['SAFETY_REVIEWER', 'SUPER_ADMIN'];
/** Super admins see full emails, search by name and get the profile section (ADR 0062 amendment 2). */
const isSuper = (actor: AuthContext) => actor.roles.includes('SUPER_ADMIN');
const canSeeSafety = (actor: AuthContext) => actor.roles.some((r) => SAFETY_ROLES.includes(r));
/**
 * Faith and genotype consents (ADRs 0004, 0038): even that someone agreed to be asked is
 * sensitive, so support agents never see these consent records (product owner, 2026-12-12).
 */
const SENSITIVE_CONSENTS = ['SENSITIVE_DATA_FAITH', 'SENSITIVE_DATA_GENOTYPE'] as const;
const SENSITIVE_CONSENT_ROLES: Role[] = ['SUPER_ADMIN', 'SAFETY_REVIEWER', 'OPERATIONS_ADMIN'];
const canSeeSensitiveConsents = (actor: AuthContext) => actor.roles.some((r) => SENSITIVE_CONSENT_ROLES.includes(r));

/** What a list row needs, and nothing more: no profile answers, photos, chats or circles. */
const ROW_SELECT = {
  id: true,
  preferredName: true,
  emailEncrypted: true,
  status: true,
  guestAt: true,
  hostedAt: true,
  createdAt: true,
  relationshipStatus: true,
  roles: { select: { role: true } },
  participantProfile: { select: { status: true } },
} satisfies Prisma.UserSelect;
type RowUser = Prisma.UserGetPayload<{ select: typeof ROW_SELECT }>;

/** Attempts that never reached the provider don't count (as VerificationService). */
const COUNTED_VERIFICATION = { OR: [{ resultCode: null }, { resultCode: { not: 'PROVIDER_UNAVAILABLE' } }] };

/**
 * Member lookup for the admin dashboard (ADR 0062). Exact search only — a whole email address or
 * the start of an account id — so staff can find the person a ticket is about without browsing
 * anyone else. Rows and details are explicit, minimal models; every search and view is audited.
 */
@Injectable()
export class AdminMembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly safety: SafetyReviewService,
    private readonly recommenders: RecommendersService,
  ) {}

  /**
   * The member list, for SUPER_ADMIN only (enforced by the route). Newest first, paged, minimal
   * rows (first name, id, status, joined); staff accounts and the App Review demo world are left
   * out. Every page is audited with the ids it showed. Never searchable by name.
   */
  async list(actor: AuthContext, q: MemberListQueryDto, requestId?: string): Promise<AdminPage<AdminMemberListRow>> {
    const limit = q.limit ?? ADMIN_PAGE_DEFAULT;
    const where: Prisma.UserWhereInput[] = [
      { reviewDemo: false },
      { roles: { none: { role: { in: [...ADMIN_ROLES] } } } },
    ];
    if (q.status) where.push(statusWhere(q.status));
    // The same people the sign-ups trend counts (analytics/trends.service.ts).
    if (q.signedUpFrom) where.push({ createdAt: { gte: new Date(q.signedUpFrom) }, guestAt: null, hostedAt: null });
    const rows = await this.prisma.user.findMany({
      where: { AND: where },
      select: ROW_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    const verification = await this.verificationFor(page.map((u) => u.id));
    const items: AdminMemberListRow[] = page.map((u) => this.row(u, verification.get(u.id) ?? 'NOT_STARTED', actor));
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: actor.userId,
      action: 'admin.members_listed',
      targetType: 'user',
      metadata: {
        ...(q.status ? { status: q.status } : {}),
        ...(q.signedUpFrom ? { signedUpFrom: q.signedUpFrom } : {}),
        page: q.cursor ? 'next' : 'first',
        results: items.length,
        resultIds: items.map((i) => i.id),
      },
      requestId,
    });
    return { items, nextCursor: rows.length > limit ? (page[page.length - 1]?.id ?? null) : null };
  }

  async search(actor: AuthContext, q: MemberSearchQueryDto, requestId?: string): Promise<AdminPage<AdminMemberRow>> {
    const limit = q.limit ?? ADMIN_PAGE_DEFAULT;
    const text = q.q?.trim() ?? '';
    const where: Prisma.UserWhereInput[] = [];
    let queryType: 'email' | 'id_prefix' | 'staff_list' | 'name' | 'all';
    const looksLikeId = /^[0-9a-f-]+$/i.test(text) && text.replace(/-/g, '').length >= ADMIN_ID_PREFIX_MIN;

    if (text.includes('@')) {
      const email = normalizeEmail(text);
      if (!email) throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Enter a whole email address.');
      where.push({ emailHash: this.crypto.lookupHash(email) });
      queryType = 'email';
    } else if (text && !looksLikeId && isSuper(actor)) {
      // Super admins only: any part of the name (case-insensitive).
      where.push({ preferredName: { contains: text, mode: 'insensitive' } });
      queryType = 'name';
    } else if (text) {
      const prefix = text.toLowerCase();
      if (!/^[0-9a-f-]+$/.test(prefix) || prefix.replace(/-/g, '').length < ADMIN_ID_PREFIX_MIN) {
        throw new AppError(
          HttpStatus.BAD_REQUEST,
          'SEARCH_NOT_ALLOWED',
          `Search by a whole email address or at least the first ${ADMIN_ID_PREFIX_MIN} characters of an account id.`,
        );
      }
      // An id prefix this long matches at most a handful of accounts; it can't be used to browse.
      const ids = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id::text AS id FROM users WHERE id::text LIKE ${`${prefix}%`} LIMIT 200`;
      where.push({ id: { in: ids.map((r) => r.id) } });
      queryType = 'id_prefix';
    } else if (isSuper(actor)) {
      // Super admins may filter everyone by status or role without a query.
      queryType = 'all';
    } else if (q.role && isAdminRole(q.role)) {
      // Listing staff by role is allowed; listing members is not.
      queryType = 'staff_list';
    } else {
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        'QUERY_REQUIRED',
        'Search by a whole email address or the start of an account id.',
      );
    }
    if (q.role) where.push({ roles: { some: { role: q.role } } });
    if (q.status) where.push(statusWhere(q.status));

    const rows = await this.prisma.user.findMany({
      where: { AND: where },
      select: ROW_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    const verification = await this.verificationFor(page.map((u) => u.id));
    const items = page.map((u) => this.row(u, verification.get(u.id) ?? 'NOT_STARTED', actor));

    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: actor.userId,
      action: 'admin.members_searched',
      targetType: 'user',
      // The query itself is never stored: an email is personal data. Only its kind and the result.
      metadata: {
        queryType,
        ...(q.status ? { status: q.status } : {}),
        ...(q.role ? { role: q.role } : {}),
        results: items.length,
        resultIds: items.map((i) => i.id),
      },
      requestId,
    });
    return { items, nextCursor: rows.length > limit ? (page[page.length - 1]?.id ?? null) : null };
  }

  async detail(actor: AuthContext, userId: string, requestId?: string): Promise<AdminMemberDetail> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        ...ROW_SELECT,
        phoneHash: true,
        emailHash: true,
        googleSubHash: true,
        appleSubHash: true,
        matchingRestrictedAt: true,
        phoneEncrypted: true,
      },
    });
    if (!user) throw notFound();
    const privileged = canSeeSafety(actor);
    const now = new Date();
    const p = this.prisma;
    const [
      latestVerification,
      lastSeen,
      reportsMade,
      reportsAgainst,
      blocksMade,
      blockedBy,
      activeSessions,
      friends,
      circlesCoordinated,
      circlesJoined,
      openHelpRequests,
      incidents,
      consents,
    ] = await Promise.all([
      p.verificationRecord.findFirst({
        where: { userId, ...COUNTED_VERIFICATION },
        orderBy: { startedAt: 'desc' },
      }),
      p.session.aggregate({ where: { userId }, _max: { lastSeenAt: true } }),
      p.report.count({ where: { reporterId: userId } }),
      privileged ? p.report.count({ where: { reportedUserId: userId } }) : Promise.resolve(null),
      p.block.count({ where: { blockerId: userId } }),
      privileged ? p.block.count({ where: { blockedId: userId } }) : Promise.resolve(null),
      p.session.count({ where: { userId, revokedAt: null, expiresAt: { gt: now } } }),
      p.friendship.count({ where: { status: 'ACCEPTED', OR: [{ lowId: userId }, { highId: userId }] } }),
      p.circle.count({ where: { ownerId: userId } }),
      p.circleMember.count({ where: { userId, status: 'ACTIVE' } }),
      p.helpRequest.count({ where: { userId, status: { not: 'CLOSED' } } }),
      p.safetyIncident.findMany({
        where: {
          subjectUserId: userId,
          ...(privileged ? {} : { action: { in: ['SUSPENDED', 'REINSTATED'] } }),
        },
        select: { action: true, reasonCode: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      p.consentRecord.findMany({
        where: canSeeSensitiveConsents(actor) ? { userId } : { userId, type: { notIn: [...SENSITIVE_CONSENTS] } },
        select: { type: true, status: true, policyVersion: true, grantedAt: true, withdrawnAt: true },
        orderBy: { grantedAt: 'desc' },
      }),
    ]);

    const verificationStatus = VerificationService.effective(latestVerification, now);
    const methods: AdminSignInMethod[] = [];
    if (user.emailHash) methods.push('EMAIL');
    if (user.phoneHash) methods.push('PHONE');
    if (user.googleSubHash) methods.push('GOOGLE');
    if (user.appleSubHash) methods.push('APPLE');
    const last = lastSeen._max.lastSeenAt;

    const vouchedBy = await this.recommenders.vouchesFor(userId);
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: actor.userId,
      action: 'admin.member_viewed',
      targetType: 'user',
      targetId: userId,
      requestId,
    });

    return {
      ...this.row(user, verificationStatus, actor),
      lastActiveDay: last ? last.toISOString().slice(0, 10) : null,
      signInMethods: methods,
      verification: {
        status: verificationStatus,
        provider: latestVerification?.provider ?? null,
        hasProviderReference: Boolean(latestVerification?.providerRef),
        completedAt: latestVerification?.completedAt?.toISOString() ?? null,
      },
      counts: {
        reportsMade,
        reportsAgainst,
        blocksMade,
        blockedBy,
        activeSessions,
        friends,
        circlesCoordinated,
        circlesJoined,
        openHelpRequests,
      },
      suspension: {
        suspended: user.status === 'SUSPENDED',
        matchingRestricted: privileged ? Boolean(user.matchingRestrictedAt) : null,
        history: incidents.map(
          (i): AdminSafetyEvent => ({ action: i.action, reasonCode: i.reasonCode, createdAt: i.createdAt.toISOString() }),
        ),
      },
      vouchedBy,
      consents: consents.map((c) => ({
        type: c.type,
        status: c.status,
        policyVersion: c.policyVersion,
        grantedAt: c.grantedAt.toISOString(),
        withdrawnAt: c.withdrawnAt?.toISOString() ?? null,
      })),
      profile: isSuper(actor) ? await this.profile(userId, user) : null,
    };
  }

  /** One profile photo, for SUPER_ADMIN (enforced by the route). Every view is audited. */
  async photo(actor: AuthContext, userId: string, position: number, requestId?: string): Promise<Buffer> {
    const row = await this.prisma.profilePhoto.findUnique({
      where: { userId_position: { userId, position } },
      select: { dataEncrypted: true },
    });
    if (!row) throw notFound();
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: actor.userId,
      action: 'admin.member_photo_viewed',
      targetType: 'user',
      targetId: userId,
      metadata: { position },
      requestId,
    });
    return Buffer.from(this.crypto.decrypt(row.dataEncrypted), 'base64');
  }

  /** The super-admin profile section. Never chats, chat media, genotype or faith. */
  private async profile(
    userId: string,
    user: { preferredName: string | null; emailEncrypted: string | null; phoneEncrypted: string | null; relationshipStatus: string | null },
  ): Promise<AdminMemberProfile> {
    const p = this.prisma;
    const [prof, photos, promptCount, owned, joined] = await Promise.all([
      p.participantProfile.findUnique({
        where: { userId },
        select: {
          status: true,
          dateOfBirthEncrypted: true,
          genderEncrypted: true,
          seekingGenderEncrypted: true,
          state: true,
          area: true,
          bio: true,
          workStatus: true,
          workTitle: true,
          activatedAt: true,
          withdrawnAt: true,
          intention: { select: { intention: true, marriageTimeline: true, availableToMeet: true } },
        },
      }),
      p.profilePhoto.findMany({ where: { userId }, select: { position: true }, orderBy: { position: 'asc' } }),
      p.profilePrompt.count({ where: { userId } }),
      p.circle.findMany({ where: { ownerId: userId }, select: { id: true, name: true }, orderBy: { createdAt: 'asc' } }),
      p.circleMember.findMany({ where: { userId, status: 'ACTIVE' }, select: { circle: { select: { id: true, name: true } } } }),
    ]);
    const dec = (v: string | null | undefined) => (v ? this.crypto.decrypt(v) : null);
    const dob = dec(prof?.dateOfBirthEncrypted);
    return {
      fullName: user.preferredName,
      email: dec(user.emailEncrypted),
      phone: dec(user.phoneEncrypted),
      relationshipStatus: user.relationshipStatus,
      profileStatus: prof?.status ?? null,
      gender: dec(prof?.genderEncrypted),
      seekingGender: dec(prof?.seekingGenderEncrypted),
      age: dob ? ageOn(dob) : null,
      state: prof?.state ?? null,
      area: prof?.area ?? null,
      bio: prof?.bio ?? null,
      work: prof?.workStatus ? workLine({ status: prof.workStatus, title: prof.workTitle }) : null,
      intention: prof?.intention?.intention ?? null,
      marriageTimeline: prof?.intention?.marriageTimeline ?? null,
      availableToMeet: prof?.intention?.availableToMeet ?? null,
      activatedAt: prof?.activatedAt?.toISOString() ?? null,
      withdrawnAt: prof?.withdrawnAt?.toISOString() ?? null,
      photoCount: photos.length,
      photoPositions: photos.map((x) => x.position),
      promptCount,
      circles: [
        ...owned.map((c) => ({ id: c.id, name: c.name, role: 'COORDINATOR' as const })),
        ...joined.map((m) => ({ id: m.circle.id, name: m.circle.name, role: 'MEMBER' as const })),
      ],
    };
  }

  async suspend(actor: AuthContext, userId: string, dto: SuspendDto, requestId?: string): Promise<AdminSuspensionResult> {
    await this.assertMayAct(actor, userId);
    const sessionsRevoked = await this.safety.suspendAccount(actor.userId, userId, dto.reasonCode, dto.note, requestId);
    return { userId, status: 'SUSPENDED', sessionsRevoked };
  }

  async restore(actor: AuthContext, userId: string, dto: RestoreDto, requestId?: string): Promise<AdminSuspensionResult> {
    await this.assertMayAct(actor, userId);
    await this.safety.restoreAccount(actor.userId, userId, dto.reasonCode ?? 'APPEAL_UPHELD', requestId);
    return { userId, status: 'ACTIVE', sessionsRevoked: 0 };
  }

  /** Never on yourself; on another staff account only as a super admin. */
  private async assertMayAct(actor: AuthContext, userId: string): Promise<void> {
    if (userId === actor.userId) {
      throw new AppError(HttpStatus.FORBIDDEN, 'SELF_ACTION', 'You can’t do this to your own account.');
    }
    const target = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { roles: { select: { role: true } } },
    });
    if (!target) throw notFound();
    if (target.roles.some((r) => isAdminRole(r.role)) && !actor.roles.includes('SUPER_ADMIN')) {
      throw new AppError(HttpStatus.FORBIDDEN, 'STAFF_TARGET', 'Only a super admin can do this to a staff account.');
    }
  }

  private row(u: RowUser, verificationStatus: VerificationStatus, actor: AuthContext): AdminMemberRow {
    const email = u.emailEncrypted ? this.crypto.decrypt(u.emailEncrypted) : null;
    return {
      id: u.id,
      firstName: u.preferredName?.trim().split(/\s+/)[0] || null,
      emailMasked: email ? maskEmail(email) : null,
      ...(isSuper(actor) ? { email } : {}),
      status: accountStatus(u),
      createdAt: u.createdAt.toISOString(),
      roles: u.roles.map((r) => r.role),
      verificationStatus,
      matchmakingStatus: matchmakingStatus(u),
    };
  }

  private async verificationFor(userIds: string[]): Promise<Map<string, VerificationStatus>> {
    if (!userIds.length) return new Map();
    const records = await this.prisma.verificationRecord.findMany({
      where: { userId: { in: userIds }, ...COUNTED_VERIFICATION },
      orderBy: { startedAt: 'desc' },
    });
    const out = new Map<string, VerificationStatus>();
    const now = new Date();
    for (const r of records) if (!out.has(r.userId)) out.set(r.userId, VerificationService.effective(r, now));
    return out;
  }
}

function accountStatus(u: { status: UserStatus; guestAt: Date | null; hostedAt: Date | null }): AdminAccountStatus {
  if (u.status !== 'ACTIVE') return u.status;
  if (u.guestAt) return 'GUEST';
  if (u.hostedAt) return 'HOSTED';
  return 'ACTIVE';
}

function statusWhere(s: AdminAccountStatus): Prisma.UserWhereInput {
  switch (s) {
    case 'GUEST':
      return { status: 'ACTIVE', guestAt: { not: null } };
    case 'HOSTED':
      return { status: 'ACTIVE', guestAt: null, hostedAt: { not: null } };
    case 'ACTIVE':
      return { status: 'ACTIVE', guestAt: null, hostedAt: null };
    default:
      return { status: s };
  }
}

function matchmakingStatus(u: Pick<RowUser, 'relationshipStatus' | 'participantProfile'>): AdminMatchmakingStatus {
  if (u.relationshipStatus && u.relationshipStatus !== 'SINGLE') return 'RECOMMENDER_ONLY';
  switch (u.participantProfile?.status) {
    case 'ACTIVE':
      return 'PARTICIPATING';
    case 'ONBOARDING':
      return 'SETTING_UP';
    case 'WITHDRAWN':
      return 'WITHDRAWN';
    default:
      return 'NOT_STARTED';
  }
}
