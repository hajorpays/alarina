import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ADMIN_PAGE_DEFAULT,
  CIRCLE_OPENS_AT,
  type AdminCircleDetail,
  type AdminCircleRow,
  type AdminCircleState,
  type AdminPage,
  type Role,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import type { AuthContext } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';
import type { CircleListQueryDto } from './dto';

const MEMBER_LIST_ROLES: Role[] = ['SAFETY_REVIEWER', 'SUPER_ADMIN'];
const isSuper = (actor: AuthContext) => actor.roles.includes('SUPER_ADMIN');
const named = (name: string | null | undefined) => name?.trim() || null;

/**
 * Circles overview for the admin dashboard (ADR 0062). The list holds counts and the
 * coordinator's id only, never the members; the detail adds the coordinator's first name, and
 * member ids with join dates for safety reviewers. Super admins, who can open every account, read
 * names instead (amendment 4). Detail views are audited.
 */
@Injectable()
export class AdminCirclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthContext, q: CircleListQueryDto, requestId?: string): Promise<AdminPage<AdminCircleRow>> {
    const limit = q.limit ?? ADMIN_PAGE_DEFAULT;
    let after = Prisma.empty;
    if (q.cursor) {
      const c = await this.prisma.circle.findUnique({ where: { id: q.cursor }, select: { createdAt: true } });
      if (!c) throw new AppError(HttpStatus.BAD_REQUEST, 'BAD_CURSOR', 'That page is no longer available.');
      after = Prisma.sql`AND (created_at, id) < (${c.createdAt}, ${q.cursor}::uuid)`;
    }
    const open = Prisma.sql`members >= ${CIRCLE_OPENS_AT}`;
    const state =
      q.state === 'FORMING'
        ? Prisma.sql`AND members < ${CIRCLE_OPENS_AT}`
        : q.state === 'OPEN'
          ? Prisma.sql`AND ${open} AND visibility <> 'PUBLIC'`
          : q.state === 'LISTED'
            ? Prisma.sql`AND ${open} AND visibility = 'PUBLIC'`
            : Prisma.empty;
    // The state depends on how many have joined, so the page is chosen in SQL.
    const ids = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id::text AS id FROM (
        SELECT c.id, c.created_at, c.visibility::text AS visibility,
          (SELECT count(*) FROM circle_members m WHERE m.circle_id = c.id AND m.status = 'ACTIVE') AS members
        FROM circles c
      ) x
      WHERE TRUE ${state} ${after}
      ORDER BY created_at DESC, id DESC
      LIMIT ${limit + 1}`;
    const pageIds = ids.slice(0, limit).map((r) => r.id);
    const rows = await this.rows(pageIds, isSuper(actor));
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: actor.userId,
      action: 'admin.circles_listed',
      metadata: { count: pageIds.length, ...(q.state ? { state: q.state } : {}) },
      requestId,
    });
    return { items: pageIds.map((id) => rows.get(id)!).filter(Boolean), nextCursor: ids.length > limit ? (pageIds[pageIds.length - 1] ?? null) : null };
  }

  async detail(actor: AuthContext, id: string, requestId?: string): Promise<AdminCircleDetail> {
    const row = (await this.rows([id], isSuper(actor))).get(id);
    if (!row) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that circle.");
    const circle = await this.prisma.circle.findUniqueOrThrow({
      where: { id },
      select: { visibility: true, owner: { select: { preferredName: true } } },
    });
    const listMembers = actor.roles.some((r) => MEMBER_LIST_ROLES.includes(r));
    const members = listMembers
      ? await this.prisma.circleMember.findMany({
          where: { circleId: id, status: 'ACTIVE' },
          select: { userId: true, joinedAt: true, user: { select: { preferredName: true } } },
          orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }],
        })
      : null;
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: actor.userId,
      action: 'admin.circle_viewed',
      targetType: 'circle',
      targetId: id,
      metadata: { membersListed: listMembers, ...(isSuper(actor) ? { named: true } : {}) },
      requestId,
    });
    return {
      ...row,
      coordinatorFirstName: circle.owner.preferredName?.trim().split(/\s+/)[0] || null,
      visibility: circle.visibility,
      members: members?.map((m) => ({ userId: m.userId, name: isSuper(actor) ? named(m.user.preferredName) : null, joinedAt: m.joinedAt?.toISOString() ?? null })) ?? null,
    };
  }

  private async rows(ids: string[], names: boolean): Promise<Map<string, AdminCircleRow>> {
    if (!ids.length) return new Map();
    const now = new Date();
    const circles = await this.prisma.circle.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
        visibility: true,
        createdAt: true,
        ownerId: true,
        owner: { select: { preferredName: true } },
        _count: {
          select: {
            members: { where: { status: 'ACTIVE' } },
            passes: { where: { revokedAt: null, expiresAt: { gt: now } } },
          },
        },
      },
    });
    const [requests, sisters] = await Promise.all([
      this.prisma.circleMember.groupBy({
        by: ['circleId'],
        where: { circleId: { in: ids }, status: 'REQUESTED', quietDecline: false },
        _count: { _all: true },
      }),
      this.prisma.sisterCircle.findMany({
        where: {
          status: 'ACTIVE',
          expiresAt: { gt: now },
          OR: [{ fromCircleId: { in: ids } }, { toCircleId: { in: ids } }],
        },
        select: { fromCircleId: true, toCircleId: true },
      }),
    ]);
    const withSister = new Set(sisters.flatMap((s) => [s.fromCircleId, s.toCircleId]));
    const out = new Map<string, AdminCircleRow>();
    for (const c of circles) {
      const members = c._count.members;
      const state: AdminCircleState =
        members < CIRCLE_OPENS_AT ? 'FORMING' : c.visibility === 'PUBLIC' ? 'LISTED' : 'OPEN';
      out.set(c.id, {
        id: c.id,
        name: c.name,
        state,
        createdAt: c.createdAt.toISOString(),
        memberCount: members,
        coordinatorId: c.ownerId,
        coordinatorName: names ? named(c.owner.preferredName) : null,
        sisterCircleActive: withSister.has(c.id),
        openJoinRequests: requests.find((r) => r.circleId === c.id)?._count._all ?? 0,
        activePasses: c._count.passes,
      });
    }
    return out;
  }
}
