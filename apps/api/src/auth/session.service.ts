import { isAdminRole } from '@alarina/shared';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import type { AuthContext } from '../common/request-context';

const DAY_MS = 86_400_000;
/** Avoid a DB write on every request; refresh lastSeenAt at most this often. */
const TOUCH_INTERVAL_MS = 5 * 60_000;

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly realtime: RealtimeService,
  ) {}

  get ttlMs(): number {
    return this.config.session.ttlDays * DAY_MS;
  }

  /** Creates a session and returns the raw token (only ever placed in the cookie). */
  async create(
    userId: string,
    deviceLabel: string | undefined,
    db: Db = this.prisma,
  ): Promise<{ token: string; sessionId: string }> {
    const token = this.crypto.randomToken(32);
    const session = await db.session.create({
      data: {
        userId,
        tokenHash: this.crypto.sha256(token),
        deviceLabel: deviceLabel?.slice(0, 120) ?? null,
        expiresAt: new Date(Date.now() + this.ttlMs),
      },
      select: { id: true },
    });
    return { token, sessionId: session.id };
  }

  /** Resolves a raw cookie token to an auth context, enforcing expiry, idle timeout and account status. */
  async resolve(token: string): Promise<AuthContext | null> {
    if (!token || token.length > 128) return null;
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: this.crypto.sha256(token) },
      include: { user: { select: { status: true, roles: { select: { role: true } } } } },
    });
    return this.check(session);
  }

  /** The same checks, for a session id carried by a real-time ticket (never the raw token). */
  async resolveId(sessionId: string): Promise<AuthContext | null> {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      include: { user: { select: { status: true, roles: { select: { role: true } } } } },
    });
    return this.check(session);
  }

  private async check(
    session:
      | (Awaited<ReturnType<PrismaService['session']['findUniqueOrThrow']>> & {
          user: { status: string; roles: { role: AuthContext['roles'][number] }[] };
        })
      | null,
  ): Promise<AuthContext | null> {
    if (!session || session.revokedAt) return null;

    const now = Date.now();
    // Staff sessions are short-lived: 12 hours at most, and an hour of inactivity ends them.
    const staff = session.user.roles.some((r) => isAdminRole(r.role));
    const idleLimit = staff ? this.config.session.staffIdleMinutes * 60_000 : this.config.session.idleDays * DAY_MS;
    const expires = staff ? Math.min(session.expiresAt.getTime(), session.createdAt.getTime() + this.config.session.staffTtlHours * 3_600_000) : session.expiresAt.getTime();
    if (expires <= now || now - session.lastSeenAt.getTime() > idleLimit) {
      await this.revoke(session.id, 'expired');
      return null;
    }
    if (session.user.status !== 'ACTIVE') {
      await this.revoke(session.id, 'account_unavailable');
      return null;
    }
    if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date() },
      });
    }
    return {
      userId: session.userId,
      sessionId: session.id,
      roles: session.user.roles.map((r) => r.role),
      signedInAt: session.createdAt,
    };
  }

  async revoke(sessionId: string, reason: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    await this.prisma.pushDevice.deleteMany({ where: { sessionId } });
    this.realtime.disconnectSession(sessionId);
  }

  /** Revokes only if the session belongs to the user — returns false otherwise (object-level check). */
  async revokeOwn(userId: string, sessionId: string): Promise<boolean> {
    const { count } = await this.prisma.session.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'user_revoked' },
    });
    if (count > 0) this.realtime.disconnectSession(sessionId);
    return count > 0;
  }

  async revokeAll(userId: string, reason: string, db: Db = this.prisma): Promise<number> {
    const { count } = await db.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    await db.pushDevice.deleteMany({ where: { userId } });
    // Called inside transactions too; the periodic recheck covers a rollback-free race.
    this.realtime.disconnectUser(userId);
    return count;
  }

  async listActive(userId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: 'desc' },
      select: { id: true, deviceLabel: true, createdAt: true, lastSeenAt: true },
    });
  }
}
