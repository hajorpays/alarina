import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { Prisma, RecommenderApproval } from '@prisma/client';
import {
  RECOMMENDER_DECLINE_REASONS,
  RECOMMENDER_PAUSE_REASONS,
  recommenderAppliedEmail,
  type AdminRecommenderDecision,
  type AdminRecommenderDetail,
  type AdminRecommenderRow,
  type AdminVouch,
  sortConfirms,
  type VouchConfirm,
  type MyRecommenderStatus,
  type RecommenderApplyRequest,
  type RecommenderStatus,
} from '@alarina/shared';
import { NotificationsService } from '../notifications/notifications.service';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService, type Db } from '../prisma/prisma.service';

const DAY = 86_400_000;
/** Approved and paused recommenders' past vouches still count; a pause only stops new ones. */
const VOUCHING: RecommenderStatus[] = ['APPROVED', 'PAUSED'];

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const first = (n?: string | null) => n?.trim().split(/\s+/)[0] || null;
const mask = (email: string | null) => {
  if (!email) return null;
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 2)}•••@${domain}`;
};

/**
 * Recommenders (ADR 0064). The team approves who may vouch for people; only an approved
 * recommender runs circles, lets people in and recommends friends. A vouch counts only when it
 * comes from an approved (or since paused) recommender, so every single who is seen in a vouched
 * launch traces back to someone the team approved and can hold accountable.
 */
@Injectable()
export class RecommendersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private readonly logger = new Logger(RecommendersService.name);

  /** Best-effort, after the application is saved: never blocks or fails it. */
  private alertTeam(): void {
    const to = this.config.teamAlerts.email;
    if (!to) return;
    setImmediate(() => {
      this.email.send({ to, tag: 'recommender-applied', ...recommenderAppliedEmail(this.config.teamAlerts.adminUrl) }).catch(() => {
        this.logger.warn({ provider: this.email.name }, 'Team alert email failed');
      });
    });
  }

  get approvalRequired(): boolean {
    return this.config.recommenders.approval;
  }

  // ─── Rules other services apply ───────────────────────────────────────────

  /**
   * Refuses unless `userId` may let someone in or recommend right now. Call it inside the
   * transaction that does it. Nothing to check when approval is off.
   */
  async assertCanVouch(db: Db, userId: string, opts: { forSomeoneElse?: boolean; orPending?: boolean } = {}): Promise<void> {
    if (!this.approvalRequired) return;
    const a = await db.recommenderApproval.findUnique({ where: { userId }, select: { status: true } });
    if (a?.status === 'APPROVED') return;
    // Setting up a circle while the team looks at your application: the invites wait (see `isApproved`).
    if (opts.orPending && a?.status === 'PENDING') return;
    // Someone saying yes to another person's circle: never explain the coordinator's standing.
    if (opts.forSomeoneElse) throw new AppError(HttpStatus.CONFLICT, 'NOT_READY', 'This circle isn’t taking new members right now.');
    if (a?.status === 'PAUSED') {
      throw new AppError(HttpStatus.FORBIDDEN, 'RECOMMENDER_PAUSED', 'Bringing people in is paused on your account for now. Write to us through Help.');
    }
    throw new AppError(
      HttpStatus.FORBIDDEN,
      'RECOMMENDER_NOT_APPROVED',
      a?.status === 'PENDING' ? 'Your recommender application is with our team. We’ll let you know soon.' : 'Become a recommender first. It only takes a minute.',
    );
  }

  /**
   * May this person's circle invites reach their friends now? False while their application is
   * pending: the circle and its invites are saved, but nobody sees or hears of them until the
   * team approves (then `decide` sends them).
   */
  async isApproved(db: Db, userId: string): Promise<boolean> {
    if (!this.approvalRequired) return true;
    const a = await db.recommenderApproval.findUnique({ where: { userId }, select: { status: true } });
    return a?.status === 'APPROVED';
  }

  /** A circle owner's or recommendation author's approval, as a Prisma filter (approval on only). */
  vouchingFilter(): Prisma.UserWhereInput | undefined {
    return this.approvalRequired ? { recommenderApproval: { status: { in: VOUCHING } } } : undefined;
  }

  /** Has an approved recommender vouched for this person: their circle, or their accepted recommendation? */
  async vouchFacts(db: Db, userId: string): Promise<{ inCircle: boolean; acceptedRecommendations: number; confirms: VouchConfirm[] }> {
    const by = this.vouchingFilter();
    const [circles, accepted] = await Promise.all([
      db.circleMember.count({ where: { userId, status: 'ACTIVE', ...(by ? { circle: { owner: by } } : {}) } }),
      db.recommendation.findMany({ where: { participantId: userId, status: 'ACCEPTED', ...(by ? { recommender: by } : {}) }, select: { confirms: true } }),
    ]);
    return { inCircle: circles > 0, acceptedRecommendations: accepted.length, confirms: sortConfirms(accepted.flatMap((r) => r.confirms)) };
  }

  // ─── Members ──────────────────────────────────────────────────────────────

  async mine(userId: string, now = new Date()): Promise<MyRecommenderStatus> {
    const a = await this.prisma.recommenderApproval.findUnique({ where: { userId } });
    return this.statusOf(a, now);
  }

  private statusOf(a: RecommenderApproval | null, now: Date): MyRecommenderStatus {
    const againAt = a?.status === 'DECLINED' && a.decidedAt ? new Date(a.decidedAt.getTime() + this.config.recommenders.reapplyDays * DAY) : null;
    return {
      approvalRequired: this.approvalRequired,
      status: a?.status ?? 'NONE',
      canVouch: !this.approvalRequired || a?.status === 'APPROVED',
      appliedAt: a?.appliedAt.toISOString() ?? null,
      canApplyAgainAt: againAt && againAt > now ? againAt.toISOString() : null,
    };
  }

  async apply(userId: string, dto: RecommenderApplyRequest, requestId?: string, now = new Date()): Promise<MyRecommenderStatus> {
    if (dto.agree !== true) {
      throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', 'Tick the box to say you’ll only vouch for people you know.');
    }
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `recommender:${userId}`);
      const me = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { preferredName: true } });
      if (!me.preferredName) {
        throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'NAME_REQUIRED', 'Add the name your friends know you by first.');
      }
      const a = await tx.recommenderApproval.findUnique({ where: { userId } });
      if (a && a.status !== 'DECLINED') {
        throw new AppError(HttpStatus.CONFLICT, 'ALREADY_APPLIED', a.status === 'PENDING' ? 'Your application is already with our team.' : 'You’re already a recommender.');
      }
      const st = this.statusOf(a, now);
      if (st.canApplyAgainAt) {
        throw new AppError(HttpStatus.CONFLICT, 'ALREADY_APPLIED', 'You can apply again a little later.');
      }
      const data = {
        status: 'PENDING' as const,
        aboutEncrypted: this.crypto.encrypt(dto.about.trim()),
        heardFromEncrypted: dto.heardFrom?.trim() ? this.crypto.encrypt(dto.heardFrom.trim()) : null,
        appliedAt: now,
        decidedAt: null,
        decidedById: null,
        reasonCode: null,
      };
      const row = a
        ? await tx.recommenderApproval.update({ where: { id: a.id }, data })
        : await tx.recommenderApproval.create({ data: { userId, ...data } });
      await this.audit.record(
        { actorType: 'USER', actorUserId: userId, action: 'recommender.applied', targetType: 'recommender_approval', targetId: row.id, metadata: { again: !!a }, requestId },
        tx,
      );
    });
    this.alertTeam();
    return this.mine(userId, now);
  }

  // ─── The team ─────────────────────────────────────────────────────────────

  async adminList(actor: { userId: string; roles: string[] }, status: RecommenderStatus, requestId?: string): Promise<AdminRecommenderRow[]> {
    const rows = await this.prisma.recommenderApproval.findMany({
      where: { status, user: { status: { not: 'DELETED' } } },
      include: { user: { select: { id: true, preferredName: true, emailEncrypted: true } } },
      orderBy: status === 'PENDING' ? { appliedAt: 'asc' } : { decidedAt: 'desc' },
      take: 200,
    });
    const out = await Promise.all(rows.map((r) => this.row(r, actor)));
    await this.audit.record({ actorType: 'ADMIN', actorUserId: actor.userId, action: 'admin.recommenders_listed', metadata: { status, count: out.length }, requestId });
    return out;
  }

  async adminDetail(actor: { userId: string; roles: string[] }, userId: string, requestId?: string): Promise<AdminRecommenderDetail> {
    const r = await this.prisma.recommenderApproval.findFirst({
      where: { userId, user: { status: { not: 'DELETED' } } },
      include: { user: { select: { id: true, preferredName: true, emailEncrypted: true, createdAt: true } } },
    });
    if (!r) throw notFound();
    const [row, circles, friends] = await Promise.all([
      this.row(r, actor),
      this.prisma.circle.findMany({
        where: { ownerId: userId },
        select: { id: true, name: true, _count: { select: { members: { where: { status: 'ACTIVE' } } } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.friendship.count({ where: { status: 'ACCEPTED', OR: [{ lowId: userId }, { highId: userId }] } }),
    ]);
    await this.audit.record({ actorType: 'ADMIN', actorUserId: actor.userId, action: 'admin.recommender_viewed', targetType: 'user', targetId: userId, requestId });
    return {
      ...row,
      about: r.aboutEncrypted ? this.crypto.decrypt(r.aboutEncrypted) : null,
      heardFrom: r.heardFromEncrypted ? this.crypto.decrypt(r.heardFromEncrypted) : null,
      circles: circles.map((c) => ({ id: c.id, name: c.name, activeMembers: c._count.members })),
      friends,
      accountCreatedAt: r.user.createdAt.toISOString(),
    };
  }

  async decide(actor: { userId: string; roles: string[] }, userId: string, dto: AdminRecommenderDecision, requestId?: string): Promise<AdminRecommenderDetail> {
    const next: Record<AdminRecommenderDecision['decision'], { from: RecommenderStatus[]; to: RecommenderStatus; reasons: Record<string, string> | null }> = {
      APPROVE: { from: ['PENDING', 'DECLINED'], to: 'APPROVED', reasons: null },
      DECLINE: { from: ['PENDING'], to: 'DECLINED', reasons: RECOMMENDER_DECLINE_REASONS },
      PAUSE: { from: ['APPROVED'], to: 'PAUSED', reasons: RECOMMENDER_PAUSE_REASONS },
      RESTORE: { from: ['PAUSED'], to: 'APPROVED', reasons: null },
    };
    const step = next[dto.decision];
    if (!step) throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', 'Choose what to do.');
    if (step.reasons && (!dto.reason || !(dto.reason in step.reasons))) {
      throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', 'Choose a reason.');
    }
    if (userId === actor.userId) throw new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'You can’t decide on your own account.');
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `recommender:${userId}`);
      const a = await tx.recommenderApproval.findFirst({ where: { userId, user: { status: { not: 'DELETED' } } } });
      if (!a) throw notFound();
      if (!step.from.includes(a.status)) {
        throw new AppError(HttpStatus.CONFLICT, 'NOT_READY', 'Someone may have just decided on this one. Refresh to see.');
      }
      await tx.recommenderApproval.update({
        where: { id: a.id },
        data: { status: step.to, decidedAt: new Date(), decidedById: actor.userId, reasonCode: step.reasons ? dto.reason : null },
      });
      // Approved after setting up a circle while waiting: the invites they made go out now.
      if (dto.decision === 'APPROVE') {
        const held = await tx.circleMember.findMany({ where: { status: 'INVITED', broughtById: null, circle: { ownerId: userId } }, select: { id: true, userId: true } });
        for (const m of held) await this.notifications.record(tx, [m.userId], 'CIRCLE_UPDATE', m.id);
      }
      await this.audit.record(
        {
          actorType: 'ADMIN',
          actorUserId: actor.userId,
          action: ({ APPROVE: 'admin.recommender_approved', DECLINE: 'admin.recommender_declined', PAUSE: 'admin.recommender_paused', RESTORE: 'admin.recommender_restored' } as const)[dto.decision],
          targetType: 'user',
          targetId: userId,
          metadata: { from: a.status, to: step.to, ...(step.reasons ? { reason: dto.reason ?? null } : {}) },
          requestId,
        },
        tx,
      );
    });
    return this.adminDetail(actor, userId, requestId);
  }

  /** Who vouched for a member, for their account page in the dashboard. */
  async vouchesFor(userId: string): Promise<AdminVouch[]> {
    const by = this.vouchingFilter();
    const [circles, recs] = await Promise.all([
      this.prisma.circleMember.findMany({
        where: { userId, status: 'ACTIVE', ...(by ? { circle: { owner: by } } : {}) },
        select: {
          joinedAt: true,
          decidedAt: true,
          confirms: true,
          circle: { select: { name: true, owner: { select: { id: true, preferredName: true, recommenderApproval: { select: { status: true } } } } } },
        },
      }),
      this.prisma.recommendation.findMany({
        where: { participantId: userId, status: 'ACCEPTED', ...(by ? { recommender: by } : {}) },
        select: { respondedAt: true, createdAt: true, confirms: true, recommender: { select: { id: true, preferredName: true, recommenderApproval: { select: { status: true } } } } },
      }),
    ]);
    return [
      ...circles.map((m) => ({
        recommenderId: m.circle.owner.id,
        firstName: first(m.circle.owner.preferredName),
        recommenderStatus: m.circle.owner.recommenderApproval?.status ?? null,
        how: 'CIRCLE' as const,
        circleName: m.circle.name,
        confirms: sortConfirms(m.confirms),
        since: (m.joinedAt ?? m.decidedAt ?? new Date(0)).toISOString(),
      })),
      ...recs.map((r) => ({
        recommenderId: r.recommender.id,
        firstName: first(r.recommender.preferredName),
        recommenderStatus: r.recommender.recommenderApproval?.status ?? null,
        how: 'RECOMMENDATION' as const,
        circleName: null,
        confirms: sortConfirms(r.confirms),
        since: (r.respondedAt ?? r.createdAt).toISOString(),
      })),
    ].sort((a, b) => a.since.localeCompare(b.since));
  }

  private async row(
    r: RecommenderApproval & { user: { id: string; preferredName: string | null; emailEncrypted: string | null } },
    actor: { roles: string[] },
  ): Promise<AdminRecommenderRow> {
    const id = r.userId;
    const vouched: Prisma.UserWhereInput = {
      OR: [
        { circleMemberships: { some: { status: 'ACTIVE', circle: { ownerId: id } } } },
        { recommendationsGot: { some: { recommenderId: id, status: 'ACCEPTED' } } },
      ],
    };
    const [circleMembers, recommendations, reportsAboutVouched, suspendedVouched] = await Promise.all([
      this.prisma.circleMember.count({ where: { status: 'ACTIVE', circle: { ownerId: id } } }),
      this.prisma.recommendation.count({ where: { recommenderId: id, status: 'ACCEPTED' } }),
      this.prisma.report.count({ where: { reported: vouched } }),
      this.prisma.user.count({ where: { ...vouched, status: 'SUSPENDED' } }),
    ]);
    const email = r.user.emailEncrypted ? this.crypto.decrypt(r.user.emailEncrypted) : null;
    return {
      userId: id,
      firstName: first(r.user.preferredName),
      emailMasked: mask(email),
      ...(actor.roles.includes('SUPER_ADMIN') ? { email } : {}),
      status: r.status,
      appliedAt: r.appliedAt.toISOString(),
      decidedAt: r.decidedAt?.toISOString() ?? null,
      reasonCode: r.reasonCode,
      vouchedFor: { circleMembers, recommendations },
      reportsAboutVouched,
      suspendedVouched,
    };
  }
}
