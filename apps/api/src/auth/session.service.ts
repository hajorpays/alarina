import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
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
    if (!session || session.revokedAt) return null;

    const now = Date.now();
    const idleLimit = this.config.session.idleDays * DAY_MS;
    if (session.expiresAt.getTime() <= now || now - session.lastSeenAt.getTime() > idleLimit) {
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
    };
  }

  async revoke(sessionId: string, reason: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  /** Revokes only if the session belongs to the user — returns false otherwise (object-level check). */
  async revokeOwn(userId: string, sessionId: string): Promise<boolean> {
    const { count } = await this.prisma.session.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'user_revoked' },
    });
    return count > 0;
  }

  async revokeAll(userId: string, reason: string, db: Db = this.prisma): Promise<number> {
    const { count } = await db.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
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
