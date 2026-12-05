import { Inject, Injectable } from '@nestjs/common';
import type { ConsentSource, ConsentType } from '@prisma/client';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { PrismaService, type Db } from '../prisma/prisma.service';

export interface ConsentSummary {
  type: ConsentType;
  status: 'GRANTED' | 'WITHDRAWN';
  policyVersion: string;
  source: ConsentSource;
  grantedAt: string;
  withdrawnAt: string | null;
}

/**
 * The single writer for the consent ledger (CLAUDE.md §6.3). Each grant is a new row recording
 * type, policy version, source and time; withdrawal marks the active row. Rows are never deleted
 * while the account exists, so the history stays auditable.
 */
@Injectable()
export class ConsentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async isActive(db: Db, userId: string, type: ConsentType): Promise<boolean> {
    const row = await db.consentRecord.findFirst({
      where: { userId, type, status: 'GRANTED', withdrawnAt: null },
      select: { id: true },
    });
    return row !== null;
  }

  /** Grants `type` at the current policy version. No-op when already granted at that version. */
  async grant(
    db: Db,
    userId: string,
    type: ConsentType,
    source: ConsentSource,
    requestId?: string,
  ): Promise<void> {
    const policyVersion = this.config.policy.combined;
    const current = await db.consentRecord.findFirst({
      where: { userId, type, status: 'GRANTED', withdrawnAt: null },
      orderBy: { grantedAt: 'desc' },
    });
    if (current?.policyVersion === policyVersion) return;
    if (current) {
      // Superseded by a grant under the new policy version.
      await db.consentRecord.updateMany({
        where: { userId, type, status: 'GRANTED', withdrawnAt: null },
        data: { status: 'WITHDRAWN', withdrawnAt: new Date() },
      });
    }
    await db.consentRecord.create({
      data: { userId, type, status: 'GRANTED', policyVersion, source },
    });
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId: userId,
        action: 'consent.granted',
        targetType: 'consent',
        metadata: { type, policyVersion, source },
        requestId,
      },
      db,
    );
  }

  /** Withdraws every active grant of each type. Returns the types that were actually withdrawn. */
  async withdraw(
    db: Db,
    userId: string,
    types: ConsentType[],
    requestId?: string,
  ): Promise<ConsentType[]> {
    const withdrawn: ConsentType[] = [];
    for (const type of types) {
      const { count } = await db.consentRecord.updateMany({
        where: { userId, type, status: 'GRANTED', withdrawnAt: null },
        data: { status: 'WITHDRAWN', withdrawnAt: new Date() },
      });
      if (count > 0) {
        withdrawn.push(type);
        await this.audit.record(
          {
            actorType: 'USER',
            actorUserId: userId,
            action: 'consent.withdrawn',
            targetType: 'consent',
            metadata: { type },
            requestId,
          },
          db,
        );
      }
    }
    return withdrawn;
  }

  /** The owner's own consent history, newest first. */
  async list(userId: string): Promise<ConsentSummary[]> {
    const rows = await this.prisma.consentRecord.findMany({
      where: { userId },
      orderBy: { grantedAt: 'desc' },
    });
    return rows.map((r) => ({
      type: r.type,
      status: r.status,
      policyVersion: r.policyVersion,
      source: r.source,
      grantedAt: r.grantedAt.toISOString(),
      withdrawnAt: r.withdrawnAt?.toISOString() ?? null,
    }));
  }
}
