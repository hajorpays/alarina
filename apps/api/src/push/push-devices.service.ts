import { Injectable } from '@nestjs/common';
import type { PushPlatform } from '@prisma/client';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import type { PushTarget } from './push-provider';

/** Registration and look-up of phones for push nudges (ADR 0026). */
@Injectable()
export class PushDevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  /**
   * Registers this phone for the signed-in session. A token identifies one app install, so if it
   * was registered before (another account signed in on the same phone), it moves to this one.
   */
  async register(userId: string, sessionId: string, token: string, platform: PushPlatform): Promise<void> {
    const tokenHash = this.crypto.sha256(token);
    const tokenEncrypted = this.crypto.encrypt(token);
    await this.prisma.pushDevice.upsert({
      where: { tokenHash },
      create: { userId, sessionId, tokenHash, tokenEncrypted, platform },
      update: { userId, sessionId, tokenEncrypted, platform },
    });
  }

  /** Stops pushes to the phone using this session. */
  async unregister(sessionId: string): Promise<void> {
    await this.prisma.pushDevice.deleteMany({ where: { sessionId } });
  }

  /** Phones whose session is still valid. */
  async targets(userId: string, now = new Date()): Promise<PushTarget[]> {
    const rows = await this.prisma.pushDevice.findMany({
      where: { userId, session: { revokedAt: null, expiresAt: { gt: now } } },
      select: { id: true, tokenEncrypted: true },
    });
    return rows.map((r) => ({ deviceId: r.id, token: this.crypto.decrypt(r.tokenEncrypted) }));
  }

  async remove(deviceIds: string[]): Promise<void> {
    if (deviceIds.length) await this.prisma.pushDevice.deleteMany({ where: { id: { in: deviceIds } } });
  }
}
