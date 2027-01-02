import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ADMIN_PAGE_DEFAULT,
  type AdminFriendSetupRow,
  type AdminFriendSetupState,
  type AdminInvitationList,
  type AdminPage,
  type AdminPassRow,
  type AdminPassState,
  type InvitationStatus,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';
import type { PageQueryDto, PassListQueryDto } from './dto';

const INVITATION_STATUSES: InvitationStatus[] = ['PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN'];

/** Takes `limit + 1` rows and turns them into a page. */
function page<T extends { id: string }>(rows: T[], limit: number): { rows: T[]; nextCursor: string | null } {
  const out = rows.slice(0, limit);
  return { rows: out, nextCursor: rows.length > limit ? (out[out.length - 1]?.id ?? null) : null };
}

const cursorArgs = (q: PageQueryDto): { cursor?: { id: string }; skip?: number } =>
  q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {};

/**
 * Operations lists for the admin dashboard (ADR 0062): invitations, friend set-ups and passes.
 * Opaque ids, states and dates only — never an invitee's contact, a set-up's name or photo, or
 * who holds a pass. Each read is audited with its count, as the other operations views.
 */
@Injectable()
export class AdminListsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async logAccess(actor: AuthContext, action: string, count: number, requestId?: string) {
    await this.audit.record({ actorType: 'ADMIN', actorUserId: actor.userId, action, metadata: { count }, requestId });
  }

  async invitations(actor: AuthContext, q: PageQueryDto, requestId?: string): Promise<AdminInvitationList> {
    const limit = q.limit ?? ADMIN_PAGE_DEFAULT;
    const [grouped, rows] = await Promise.all([
      this.prisma.invitation.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.invitation.findMany({
        select: { id: true, channel: true, status: true, createdAt: true, expiresAt: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...cursorArgs(q),
      }),
    ]);
    const p = page(rows, limit);
    await this.logAccess(actor, 'admin.invitations_viewed', p.rows.length, requestId);
    return {
      statusCounts: Object.fromEntries(
        INVITATION_STATUSES.map((s) => [s, grouped.find((g) => g.status === s)?._count._all ?? 0]),
      ) as Record<InvitationStatus, number>,
      items: p.rows.map((r) => ({
        id: r.id,
        channel: r.channel,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        expiresAt: r.expiresAt.toISOString(),
      })),
      nextCursor: p.nextCursor,
    };
  }

  async friendSetups(actor: AuthContext, q: PageQueryDto, requestId?: string): Promise<AdminPage<AdminFriendSetupRow>> {
    const limit = q.limit ?? ADMIN_PAGE_DEFAULT;
    const rows = await this.prisma.profileDraft.findMany({
      // Never the photo, the coordinator, the circle or the invite's name and email.
      select: {
        id: true,
        createdAt: true,
        nominationId: true,
        shownAt: true,
        expiresAt: true,
        claimedAt: true,
        closedAt: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...cursorArgs(q),
    });
    const p = page(rows, limit);
    await this.logAccess(actor, 'admin.friend_setups_viewed', p.rows.length, requestId);
    const now = new Date();
    return {
      items: p.rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        state: setupState(r, now),
        expiresAt: r.expiresAt?.toISOString() ?? null,
      })),
      nextCursor: p.nextCursor,
    };
  }

  async passes(actor: AuthContext, q: PassListQueryDto, requestId?: string): Promise<AdminPage<AdminPassRow>> {
    const limit = q.limit ?? ADMIN_PAGE_DEFAULT;
    const now = new Date();
    const where: Prisma.CirclePassWhereInput =
      q.state === 'ACTIVE'
        ? { revokedAt: null, expiresAt: { gt: now } }
        : q.state === 'EXPIRED'
          ? { revokedAt: null, expiresAt: { lte: now } }
          : q.state === 'REVOKED'
            ? { revokedAt: { not: null } }
            : {};
    const rows = await this.prisma.circlePass.findMany({
      where,
      // Never the holder.
      select: { id: true, circleId: true, circle: { select: { name: true } }, grantedAt: true, expiresAt: true, revokedAt: true },
      orderBy: [{ grantedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...cursorArgs(q),
    });
    const p = page(rows, limit);
    await this.logAccess(actor, 'admin.passes_viewed', p.rows.length, requestId);
    return {
      items: p.rows.map((r) => ({
        id: r.id,
        circleId: r.circleId,
        circleName: r.circle.name,
        state: passState(r, now),
        startsAt: r.grantedAt.toISOString(),
        endsAt: r.expiresAt.toISOString(),
      })),
      nextCursor: p.nextCursor,
    };
  }
}

function passState(r: { revokedAt: Date | null; expiresAt: Date }, now: Date): AdminPassState {
  if (r.revokedAt) return 'REVOKED';
  return r.expiresAt <= now ? 'EXPIRED' : 'ACTIVE';
}

function setupState(
  r: { nominationId: string | null; shownAt: Date | null; expiresAt: Date | null; claimedAt: Date | null; closedAt: Date | null },
  now: Date,
): AdminFriendSetupState {
  if (r.claimedAt) return 'CLAIMED';
  if (r.closedAt) return 'CLOSED';
  if (r.shownAt) return r.expiresAt && r.expiresAt <= now ? 'EXPIRED' : 'SHOWN';
  return r.nominationId ? 'SENT' : 'DRAFT';
}
